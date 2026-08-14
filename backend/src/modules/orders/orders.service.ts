import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { UpdateStatusDto } from './dto/update-status.dto';

// 工单状态机：
//   ACCEPTED → ON_SITE → REPAIRING → AWAITING_ACCEPTANCE → COMPLETED
//   ACCEPTED/ON_SITE/REPAIRING/AWAITING_ACCEPTANCE → CANCELLED
const VALID_TRANSITIONS: Record<string, string[]> = {
  ACCEPTED: ['ON_SITE', 'CANCELLED'],
  ON_SITE: ['REPAIRING', 'CANCELLED'],
  REPAIRING: ['AWAITING_ACCEPTANCE', 'CANCELLED'],
  AWAITING_ACCEPTANCE: ['COMPLETED', 'CANCELLED'],
};

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  // 电工接单：校验需求状态、资质审核、技能匹配、防重复接单
  async accept(demandId: number, electricianId: number) {
    const demand = await this.prisma.demand.findUnique({
      where: { id: demandId },
    });
    if (!demand) throw new NotFoundException('需求不存在');
    if (demand.status !== 'OPEN') {
      throw new BadRequestException('该需求已不可接单');
    }
    if (demand.customerId === electricianId) {
      throw new BadRequestException('不能接自己发布的需求');
    }

    const profile = await this.prisma.electricianProfile.findUnique({
      where: { userId: electricianId },
    });
    if (!profile || profile.status !== 'APPROVED') {
      throw new ForbiddenException('资质未通过审核，无法接单');
    }

    const certTypes =
      demand.deviceType === 'TRANSFORMER'
        ? ['TRANSFORMER', 'BOTH']
        : ['CHARGING_PILE', 'BOTH'];
    if (!certTypes.includes(profile.certType)) {
      throw new ForbiddenException('资质类型与需求设备不匹配');
    }

    const existing = await this.prisma.order.findFirst({
      where: { demandId, status: { not: 'CANCELLED' } },
    });
    if (existing) throw new BadRequestException('该需求已被接单');

    // 事务：创建工单 + 需求状态置为已接单
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: { demandId, electricianId },
      });
      await tx.demand.update({
        where: { id: demandId },
        data: { status: 'ACCEPTED' },
      });
      return order;
    });
  }

  // 状态流转（W1 简化：需求方与电工均可操作，阶段二加角色细分校验）
  async updateStatus(orderId: number, userId: number, dto: UpdateStatusDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { demand: true },
    });
    if (!order) throw new NotFoundException('工单不存在');

    // 仅工单双方可操作
    if (
      order.demand.customerId !== userId &&
      order.electricianId !== userId
    ) {
      throw new ForbiddenException('无权操作该工单');
    }
    if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
      throw new BadRequestException('工单已结束');
    }

    const allowed = VALID_TRANSITIONS[order.status];
    if (!allowed || !allowed.includes(dto.status)) {
      throw new BadRequestException(
        `状态不能从 ${order.status} 流转到 ${dto.status}`,
      );
    }

    // 完成工单：创建结算单（阶段二接入真实支付）
    if (dto.status === 'COMPLETED') {
      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.order.update({
          where: { id: orderId },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
        await tx.demand.update({
          where: { id: order.demandId },
          data: { status: 'COMPLETED' },
        });
        const amount = order.demand.budget ?? 0;
        await tx.settlement.create({
          data: {
            orderId,
            amount,
            commissionRate: 0.1,
            commission: Math.round(amount * 0.1 * 100) / 100,
            electricianAmount: Math.round(amount * 0.9 * 100) / 100,
          },
        });
        return updated;
      });
    }

    return this.prisma.order.update({
      where: { id: orderId },
      data: { status: dto.status },
    });
  }

  // 我的工单：电工看接的单，需求方看自己需求下的单
  async mine(userId: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('用户不存在');

    if (user.role === 'ELECTRICIAN') {
      return this.prisma.order.findMany({
        where: { electricianId: userId },
        include: { demand: true },
        orderBy: { createdAt: 'desc' },
      });
    }
    return this.prisma.order.findMany({
      where: { demand: { customerId: userId } },
      include: {
        demand: true,
        electrician: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
