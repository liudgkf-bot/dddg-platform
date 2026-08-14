import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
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

// 状态中文名（通知文案用）
const STATUS_LABELS: Record<string, string> = {
  ACCEPTED: '已接单',
  ON_SITE: '已上门',
  REPAIRING: '维修中',
  AWAITING_ACCEPTANCE: '待验收',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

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

    // 派单阶段（阶段三）：仅被派单电工可接；进抢单池后人人可接
    if (demand.poolStatus === 'DISPATCHING') {
      const pending = await this.prisma.dispatch.findFirst({
        where: { demandId, electricianId, status: 'PENDING' },
      });
      if (!pending) {
        throw new BadRequestException('需求派单中，仅被派单电工可接');
      }
    }

    const existing = await this.prisma.order.findFirst({
      where: { demandId, status: { not: 'CANCELLED' } },
    });
    if (existing) throw new BadRequestException('该需求已被接单');

    // 事务：创建工单 + 需求置为已接单（条件更新防并发）+ 派单状态机 + 通知需求方
    return this.prisma.$transaction(async (tx) => {
      const flipped = await tx.demand.updateMany({
        where: { id: demandId, status: 'OPEN' },
        data: { status: 'ACCEPTED' },
      });
      if (flipped.count === 0) {
        throw new BadRequestException('该需求已被接单');
      }
      const order = await tx.order.create({
        data: { demandId, electricianId },
      });
      // 本人派单置 ACCEPTED，同需求其余待响应派单失效
      await tx.dispatch.updateMany({
        where: { demandId, electricianId, status: 'PENDING' },
        data: { status: 'ACCEPTED', respondedAt: new Date() },
      });
      await tx.dispatch.updateMany({
        where: { demandId, status: 'PENDING' },
        data: { status: 'EXPIRED', respondedAt: new Date() },
      });
      await this.notifications.create(
        {
          userId: demand.customerId,
          type: 'ORDER_ACCEPTED',
          title: '有电工接单了',
          content: `您的需求《${demand.title}》已被接单，电工将尽快与您联系。`,
          orderId: order.id,
        },
        tx,
      );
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

    // 完成工单：创建结算单 + 通知双方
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
        // 0 元面议单：无支付环节，创建即已结算（阶段二）
        const zeroAmount = amount <= 0;
        await tx.settlement.create({
          data: {
            orderId,
            amount,
            commissionRate: 0.1,
            commission: Math.round(amount * 0.1 * 100) / 100,
            electricianAmount: Math.round(amount * 0.9 * 100) / 100,
            ...(zeroAmount ? { status: 'PAID', paidAt: new Date() } : {}),
          },
        });
        const electricianAmount = Math.round(amount * 0.9 * 100) / 100;
        await this.notifications.create(
          {
            userId: order.demand.customerId,
            type: 'ORDER_COMPLETED',
            title: '工单已完成',
            content: `工单《${order.demand.title}》已完成验收${amount > 0 ? `，请前往钱包支付 ¥${amount.toFixed(2)}` : '。'}`,
            orderId,
          },
          tx,
        );
        await this.notifications.create(
          {
            userId: order.electricianId,
            type: 'ORDER_COMPLETED',
            title: '工单已完成',
            content: `工单《${order.demand.title}》已完成验收${amount > 0 ? `，客户支付后 ¥${electricianAmount.toFixed(2)} 将进入您的钱包` : '。'}`,
            orderId,
          },
          tx,
        );
        return updated;
      });
    }

    // 普通流转：更新状态 + 通知对手方
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({
        where: { id: orderId },
        data: { status: dto.status },
      });
      const otherId =
        userId === order.demand.customerId
          ? order.electricianId
          : order.demand.customerId;
      await this.notifications.create(
        {
          userId: otherId,
          type: 'ORDER_STATUS',
          title: '工单状态更新',
          content: `工单《${order.demand.title}》状态已更新为「${STATUS_LABELS[dto.status] ?? dto.status}」。`,
          orderId,
        },
        tx,
      );
      return updated;
    });
  }

  // 我的工单：电工看接的单，需求方看自己需求下的单
  async mine(userId: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('用户不存在');

    if (user.role === 'ELECTRICIAN') {
      return this.prisma.order.findMany({
        where: { electricianId: userId },
        include: {
          demand: {
            // 已接单 = 业务关系内，返回需求方完整手机号供联系（阶段四修复）
            include: { customer: { select: { id: true, name: true, phone: true } } },
          },
        },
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
