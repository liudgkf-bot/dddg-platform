import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReviewsService } from '../reviews/reviews.service';
import { ProcessWithdrawalDto } from '../withdrawals/dto/process-withdrawal.dto';
import { WithdrawalsService } from '../withdrawals/withdrawals.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly withdrawals: WithdrawalsService,
    private readonly reviews: ReviewsService,
  ) {}

  // 待审核电工资质列表
  async pendingElectricians() {
    return this.prisma.electricianProfile.findMany({
      where: { status: 'PENDING' },
      include: { user: { select: { id: true, name: true, phone: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async approve(profileId: number) {
    const profile = await this.prisma.electricianProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) throw new NotFoundException('资质档案不存在');
    const updated = await this.prisma.electricianProfile.update({
      where: { id: profileId },
      data: { status: 'APPROVED', verifiedAt: new Date() },
    });
    await this.notifications.create({
      userId: profile.userId,
      type: 'PROFILE_APPROVED',
      title: '资质审核通过',
      content: '您的电工资质已通过平台审核，现在可以接单了。',
    });
    return updated;
  }

  async reject(profileId: number) {
    const profile = await this.prisma.electricianProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) throw new NotFoundException('资质档案不存在');
    const updated = await this.prisma.electricianProfile.update({
      where: { id: profileId },
      data: { status: 'REJECTED' },
    });
    await this.notifications.create({
      userId: profile.userId,
      type: 'PROFILE_REJECTED',
      title: '资质审核未通过',
      content: '您的电工资质未通过审核，请检查资质材料后重新提交。',
    });
    return updated;
  }

  // 需求监管：全状态列表，可按状态筛选
  async listDemands(status?: string) {
    return this.prisma.demand.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
  }

  // 下架需求（仅待接单状态可下架，下架后大厅不再展示）
  async offlineDemand(id: number) {
    const demand = await this.prisma.demand.findUnique({ where: { id } });
    if (!demand) throw new NotFoundException('需求不存在');
    if (demand.status !== 'OPEN') {
      throw new BadRequestException('仅待接单状态的需求可下架');
    }
    return this.prisma.demand.update({
      where: { id },
      data: { status: 'OFFLINE' },
    });
  }

  // 订单监管：全量工单
  async listOrders() {
    return this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        demand: { select: { id: true, title: true, deviceType: true } },
        electrician: { select: { id: true, name: true, phone: true } },
      },
    });
  }

  // 提现监管（阶段二）
  listWithdrawals(status?: string) {
    return this.prisma.withdrawal.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      include: {
        electrician: { select: { id: true, name: true, phone: true } },
      },
    });
  }

  approveWithdrawal(id: number, adminId: number) {
    return this.withdrawals.approve(id, adminId);
  }

  rejectWithdrawal(
    id: number,
    adminId: number,
    dto: ProcessWithdrawalDto,
  ) {
    return this.withdrawals.reject(id, adminId, dto);
  }

  // 评价监管：恶意差评申诉（阶段二）
  listReviews() {
    return this.reviews.listAll();
  }

  deleteReview(id: number) {
    return this.reviews.adminDelete(id);
  }

  // 数据看板：核心统计数字
  async stats() {
    const [
      users,
      electricians,
      demandsByStatus,
      ordersByStatus,
      pendingProfiles,
      settlementAgg,
      withdrawalPending,
      withdrawalPaidAgg,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'ELECTRICIAN' } }),
      this.prisma.demand.groupBy({ by: ['status'], _count: true }),
      this.prisma.order.groupBy({ by: ['status'], _count: true }),
      this.prisma.electricianProfile.count({ where: { status: 'PENDING' } }),
      this.prisma.settlement.aggregate({
        _sum: { amount: true, commission: true },
      }),
      this.prisma.withdrawal.count({ where: { status: 'REQUESTED' } }),
      this.prisma.withdrawal.aggregate({
        where: { status: 'PAID' },
        _sum: { amount: true },
      }),
    ]);
    const byStatus = (
      rows: { status: string; _count: number }[],
      s: string,
    ) => rows.find((r) => r.status === s)?._count ?? 0;
    return {
      users,
      electricians,
      pendingProfiles,
      demands: {
        total: demandsByStatus.reduce((a, r) => a + r._count, 0),
        open: byStatus(demandsByStatus, 'OPEN'),
        completed: byStatus(demandsByStatus, 'COMPLETED'),
      },
      orders: {
        total: ordersByStatus.reduce((a, r) => a + r._count, 0),
        completed: byStatus(ordersByStatus, 'COMPLETED'),
      },
      settlements: {
        amount: settlementAgg._sum.amount ?? 0,
        commission: settlementAgg._sum.commission ?? 0,
      },
      withdrawals: {
        pending: withdrawalPending,
        paidTotal: withdrawalPaidAgg._sum.amount ?? 0,
      },
    };
  }
}
