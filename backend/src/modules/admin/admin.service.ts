import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PrismaService } from '../../common/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DispatchesService } from '../dispatches/dispatches.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReviewsService } from '../reviews/reviews.service';
import { CleanupService } from '../uploads/cleanup.service';
import { ProcessWithdrawalDto } from '../withdrawals/dto/process-withdrawal.dto';
import { WithdrawalsService } from '../withdrawals/withdrawals.service';
import { QueryDemandsDto } from './dto/query-demands.dto';
import { QueryWithdrawalsDto } from './dto/query-withdrawals.dto';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly withdrawals: WithdrawalsService,
    private readonly reviews: ReviewsService,
    private readonly dispatches: DispatchesService,
    private readonly audit: AuditService,
    private readonly cleanup: CleanupService,
  ) {}

  // 待审核电工资质列表（阶段四：分页）
  async pendingElectricians(query: PaginationQueryDto) {
    const [list, total] = await Promise.all([
      this.prisma.electricianProfile.findMany({
        where: { status: 'PENDING' },
        include: { user: { select: { id: true, name: true, phone: true } } },
        orderBy: { createdAt: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.electricianProfile.count({ where: { status: 'PENDING' } }),
    ]);
    return { list, total, page: query.page, pageSize: query.pageSize };
  }

  // 资质审核通过（阶段四：事务化 + 审计，失败不落日志）
  async approve(profileId: number, adminId: number) {
    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.electricianProfile.findUnique({
        where: { id: profileId },
      });
      if (!profile) throw new NotFoundException('资质档案不存在');
      const updated = await tx.electricianProfile.update({
        where: { id: profileId },
        data: { status: 'APPROVED', verifiedAt: new Date() },
      });
      await this.notifications.create(
        {
          userId: profile.userId,
          type: 'PROFILE_APPROVED',
          title: '资质审核通过',
          content: '您的电工资质已通过平台审核，现在可以接单了。',
        },
        tx,
      );
      await this.audit.create(
        {
          adminId,
          action: 'PROFILE_APPROVE',
          targetType: 'ELECTRICIAN_PROFILE',
          targetId: profileId,
          detail: JSON.stringify({ electricianId: profile.userId }),
        },
        tx,
      );
      return updated;
    });
  }

  // 资质审核驳回（阶段四：事务化 + 审计）
  async reject(profileId: number, adminId: number) {
    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.electricianProfile.findUnique({
        where: { id: profileId },
      });
      if (!profile) throw new NotFoundException('资质档案不存在');
      const updated = await tx.electricianProfile.update({
        where: { id: profileId },
        data: { status: 'REJECTED' },
      });
      await this.notifications.create(
        {
          userId: profile.userId,
          type: 'PROFILE_REJECTED',
          title: '资质审核未通过',
          content: '您的电工资质未通过审核，请检查资质材料后重新提交。',
        },
        tx,
      );
      await this.audit.create(
        {
          adminId,
          action: 'PROFILE_REJECT',
          targetType: 'ELECTRICIAN_PROFILE',
          targetId: profileId,
          detail: JSON.stringify({ electricianId: profile.userId }),
        },
        tx,
      );
      return updated;
    });
  }

  // 需求监管：全状态列表，可按状态筛选（阶段四：分页）
  async listDemands(query: QueryDemandsDto) {
    const where = query.status ? { status: query.status } : {};
    const [list, total] = await Promise.all([
      this.prisma.demand.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          customer: { select: { id: true, name: true, phone: true } },
        },
      }),
      this.prisma.demand.count({ where }),
    ]);
    return { list, total, page: query.page, pageSize: query.pageSize };
  }

  // 下架需求（仅待接单状态可下架，下架后大厅不再展示；顺带失效待响应派单）
  async offlineDemand(id: number, adminId: number) {
    const demand = await this.prisma.demand.findUnique({ where: { id } });
    if (!demand) throw new NotFoundException('需求不存在');
    if (demand.status !== 'OPEN') {
      throw new BadRequestException('仅待接单状态的需求可下架');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.dispatch.updateMany({
        where: { demandId: id, status: 'PENDING' },
        data: { status: 'EXPIRED', respondedAt: new Date() },
      });
      const updated = await tx.demand.update({
        where: { id },
        data: { status: 'OFFLINE' },
      });
      await this.audit.create(
        {
          adminId,
          action: 'DEMAND_OFFLINE',
          targetType: 'DEMAND',
          targetId: id,
          detail: JSON.stringify({ title: demand.title }),
        },
        tx,
      );
      return updated;
    });
  }

  // 恢复上架（阶段四）：OFFLINE → OPEN 且直接进抢单池——
  //   显式 IN_POOL 规避懒过期误转池、不重复派单（Dispatch 唯一约束）
  async restoreDemand(id: number, adminId: number) {
    const demand = await this.prisma.demand.findUnique({ where: { id } });
    if (!demand) throw new NotFoundException('需求不存在');
    if (demand.status !== 'OFFLINE') {
      throw new BadRequestException('仅已下架的需求可恢复上架');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.demand.update({
        where: { id },
        data: { status: 'OPEN', poolStatus: 'IN_POOL', openPoolAt: new Date() },
      });
      await this.audit.create(
        {
          adminId,
          action: 'DEMAND_RESTORE',
          targetType: 'DEMAND',
          targetId: id,
          detail: JSON.stringify({ title: demand.title }),
        },
        tx,
      );
      return updated;
    });
  }

  // 催单：手动把派单中需求转入抢单池（运营 + 测试确定性断言）
  async forcePool(id: number, adminId: number) {
    const demand = await this.prisma.demand.findUnique({ where: { id } });
    if (!demand) throw new NotFoundException('需求不存在');
    if (demand.status !== 'OPEN') {
      throw new BadRequestException('仅待接单状态的需求可催单转池');
    }
    if (demand.poolStatus !== 'DISPATCHING') {
      throw new BadRequestException('该需求已不在派单中');
    }
    // expireForDemand 自带事务：审计在其后以直连落一条（例外）
    await this.dispatches.expireForDemand(id);
    const updated = await this.prisma.demand.findUnique({ where: { id } });
    await this.audit.create({
      adminId,
      action: 'DEMAND_FORCE_POOL',
      targetType: 'DEMAND',
      targetId: id,
    });
    return updated;
  }

  // 订单监管：全量工单（阶段四：分页）
  async listOrders(query: PaginationQueryDto) {
    const [list, total] = await Promise.all([
      this.prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          demand: { select: { id: true, title: true, deviceType: true } },
          electrician: { select: { id: true, name: true, phone: true } },
        },
      }),
      this.prisma.order.count(),
    ]);
    return { list, total, page: query.page, pageSize: query.pageSize };
  }

  // 提现监管（阶段二；阶段四：分页）
  async listWithdrawals(query: QueryWithdrawalsDto) {
    const where = query.status ? { status: query.status } : {};
    const [list, total] = await Promise.all([
      this.prisma.withdrawal.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          electrician: { select: { id: true, name: true, phone: true } },
        },
      }),
      this.prisma.withdrawal.count({ where }),
    ]);
    return { list, total, page: query.page, pageSize: query.pageSize };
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

  // 评价监管：恶意差评申诉（阶段二；阶段四：分页）
  listReviews(query: PaginationQueryDto) {
    return this.reviews.listAll(query);
  }

  deleteReview(id: number, adminId: number) {
    return this.reviews.adminDelete(id, adminId);
  }

  // 孤儿上传文件清理（阶段四）：扫描 uploads 目录，删除未引用且超 24h 宽限的旧文件
  async cleanupUploads(adminId: number) {
    const result = await this.cleanup.cleanup();
    await this.audit.create({
      adminId,
      action: 'UPLOADS_CLEANUP',
      targetType: 'UPLOADS',
      detail: JSON.stringify(result),
    });
    return result;
  }

  // 数据看板：核心统计数字（阶段三扩展平台核心指标）
  async stats() {
    const [
      users,
      electricians,
      demandsByStatus,
      ordersByStatus,
      pendingProfiles,
      settlementAgg,
      settlementPaidAgg,
      withdrawalPending,
      withdrawalPaidAgg,
      orderRows,
      matchedDemandIds,
      activeDemands,
      acceptedDispatches,
      allOrders,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'ELECTRICIAN' } }),
      this.prisma.demand.groupBy({ by: ['status'], _count: true }),
      this.prisma.order.groupBy({ by: ['status'], _count: true }),
      this.prisma.electricianProfile.count({ where: { status: 'PENDING' } }),
      this.prisma.settlement.aggregate({
        _sum: { amount: true, commission: true },
      }),
      this.prisma.settlement.aggregate({
        where: { status: 'PAID' },
        _sum: { amount: true, commission: true },
      }),
      this.prisma.withdrawal.count({ where: { status: 'REQUESTED' } }),
      this.prisma.withdrawal.aggregate({
        where: { status: 'PAID' },
        _sum: { amount: true },
      }),
      // 响应指标：取原始行算日期差（Prisma 无法在 where 中做日期差值）
      this.prisma.order.findMany({
        where: { status: { not: 'CANCELLED' } },
        select: {
          demandId: true,
          electricianId: true,
          acceptedAt: true,
          demand: { select: { createdAt: true } },
        },
      }),
      this.prisma.order.groupBy({ by: ['demandId'] }),
      this.prisma.demand.count({
        where: { status: { notIn: ['CANCELLED', 'OFFLINE'] } },
      }),
      this.prisma.dispatch.findMany({
        where: { status: 'ACCEPTED' },
        select: { demandId: true, electricianId: true, dispatchedAt: true },
      }),
      this.prisma.order.findMany({
        where: { status: { not: 'CANCELLED' } },
        select: { demandId: true, electricianId: true, acceptedAt: true },
      }),
    ]);
    const byStatus = (
      rows: { status: string; _count: number }[],
      s: string,
    ) => rows.find((r) => r.status === s)?._count ?? 0;

    // 平台核心指标（阶段三里程碑）
    const acceptMinutes = orderRows.map(
      (o) => (o.acceptedAt.getTime() - o.demand.createdAt.getTime()) / 60000,
    );
    const avgAcceptMinutes =
      acceptMinutes.length > 0
        ? Math.round(
            (acceptMinutes.reduce((a, b) => a + b, 0) / acceptMinutes.length) *
              10,
          ) / 10
        : null;
    const within30 = acceptMinutes.filter((m) => m <= 30).length;
    // 派单响应：已接单派单 → 对应工单接单耗时均值
    const orderKey = new Map(
      allOrders.map((o) => [`${o.demandId}_${o.electricianId}`, o.acceptedAt]),
    );
    const dispatchMinutes = acceptedDispatches
      .map((d) => {
        const acceptedAt = orderKey.get(`${d.demandId}_${d.electricianId}`);
        return acceptedAt
          ? (acceptedAt.getTime() - d.dispatchedAt.getTime()) / 60000
          : null;
      })
      .filter((m): m is number => m != null);
    const avgDispatchResponseMinutes =
      dispatchMinutes.length > 0
        ? Math.round(
            (dispatchMinutes.reduce((a, b) => a + b, 0) /
              dispatchMinutes.length) *
              10,
          ) / 10
        : null;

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
      // 平台核心指标（阶段三）：
      //   GMV = 已支付结算单金额；匹配率 = 有工单需求 ÷ 活跃需求；
      //   30 分钟响应达成率 = (接单时间 − 需求发布时间) ≤ 30 分钟的工单占比
      platform: {
        gmv: Math.round((settlementPaidAgg._sum.amount ?? 0) * 100) / 100,
        commission: Math.round((settlementPaidAgg._sum.commission ?? 0) * 100) / 100,
        matchRate:
          activeDemands > 0
            ? Math.round((matchedDemandIds.length / activeDemands) * 1000) / 10
            : 0,
        responseWithin30Rate:
          acceptMinutes.length > 0
            ? Math.round((within30 / acceptMinutes.length) * 1000) / 10
            : 0,
        avgAcceptMinutes,
        avgDispatchResponseMinutes,
      },
    };
  }
}
