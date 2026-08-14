import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { WithdrawalsService } from '../withdrawals/withdrawals.service';

// 三方数据看板（阶段三）：需求方看工单/费用，电工看收入/评分；平台侧见 /admin/stats
@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly withdrawals: WithdrawalsService,
  ) {}

  async mine(userId: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('用户不存在');
    return user.role === 'ELECTRICIAN'
      ? this.electricianStats(userId)
      : this.customerStats(userId);
  }

  // 需求方看板：工单总数/进行中/已完成 + 累计支付金额
  private async customerStats(customerId: number) {
    const [orders, paidAgg] = await Promise.all([
      this.prisma.order.findMany({
        where: { demand: { customerId } },
        select: { status: true },
      }),
      this.prisma.settlement.aggregate({
        where: { status: 'PAID', order: { demand: { customerId } } },
        _sum: { amount: true },
      }),
    ]);
    const inProgress = orders.filter((o) =>
      ['ACCEPTED', 'ON_SITE', 'REPAIRING', 'AWAITING_ACCEPTANCE'].includes(
        o.status,
      ),
    ).length;
    return {
      role: 'CUSTOMER',
      orders: {
        total: orders.length,
        inProgress,
        completed: orders.filter((o) => o.status === 'COMPLETED').length,
      },
      paidAmount: Math.round((paidAgg._sum.amount ?? 0) * 100) / 100,
    };
  }

  // 电工看板：累计所得/可提现余额 + 信用分/平均星级 + 接单数/完成率
  private async electricianStats(electricianId: number) {
    const [incomeAgg, balance, profile, ratingAgg, ordersByStatus] =
      await Promise.all([
        this.prisma.settlement.aggregate({
          where: { status: 'PAID', order: { electricianId } },
          _sum: { electricianAmount: true },
        }),
        this.withdrawals.getBalance(electricianId),
        this.prisma.electricianProfile.findUnique({
          where: { userId: electricianId },
          select: { creditScore: true },
        }),
        this.prisma.review.aggregate({
          where: { revieweeId: electricianId },
          _avg: { score: true },
        }),
        this.prisma.order.groupBy({
          by: ['status'],
          where: { electricianId },
          _count: true,
        }),
      ]);
    const count = (s: string) =>
      ordersByStatus.find((r) => r.status === s)?._count ?? 0;
    const total = ordersByStatus.reduce((a, r) => a + r._count, 0);
    const completed = count('COMPLETED');
    return {
      role: 'ELECTRICIAN',
      income: {
        earned: Math.round((incomeAgg._sum.electricianAmount ?? 0) * 100) / 100,
        balance,
      },
      credit: {
        creditScore: profile?.creditScore ?? 100,
        avgRating:
          ratingAgg._avg.score == null
            ? null
            : Math.round(ratingAgg._avg.score * 10) / 10,
      },
      orders: {
        total,
        completed,
        completionRate: total > 0 ? Math.round((completed / total) * 1000) / 10 : 0,
      },
    };
  }
}
