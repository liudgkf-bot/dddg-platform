import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { MatchingService } from '../matching/matching.service';
import { NotificationsService } from '../notifications/notifications.service';

// 派单+抢单混合策略（阶段三）：
//   需求发布 → 事务内匹配 Top-N 并派单（DISPATCHING，仅被派单电工可接）
//   → 超时未响应 → 转抢单池（IN_POOL，人人可接）+ 通知其余候选
//   超时转池以懒过期为主（查看需求时触发）、cron 清扫为辅（进程重启/无访问兜底）
@Injectable()
export class DispatchesService implements OnModuleInit, OnModuleDestroy {
  constructor(
    private readonly prisma: PrismaService,
    private readonly matching: MatchingService,
    private readonly notifications: NotificationsService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  // 定时扫描注册（间隔经 env 可配，smoke 测试用短周期）
  onModuleInit() {
    const interval = setInterval(() => {
      void this.sweepExpired().catch(() => undefined);
    }, this.scanIntervalSeconds() * 1000);
    this.schedulerRegistry.addInterval('dispatch-expiry-sweep', interval);
  }

  onModuleDestroy() {
    try {
      this.schedulerRegistry.deleteInterval('dispatch-expiry-sweep');
    } catch {
      /* 已清理则忽略 */
    }
  }

  // 派单：匹配 Top-N 建 PENDING 派单 + 通知被派电工（在需求创建事务内调用）
  // 返回派单数量；0 = 无候选电工（调用方应把需求直接置 IN_POOL）
  async dispatchForDemand(
    tx: Prisma.TransactionClient,
    demand: {
      id: number;
      title: string;
      deviceType: string;
      address: string;
      lat: number;
      lng: number;
    },
  ): Promise<number> {
    const candidates = await this.matching.matchForDemand(demand, this.topN());
    if (candidates.length === 0) return 0;
    await tx.dispatch.createMany({
      data: candidates.map((c) => ({
        demandId: demand.id,
        electricianId: c.electricianId,
      })),
    });
    for (const c of candidates) {
      await this.notifications.create(
        {
          userId: c.electricianId,
          type: 'DEMAND_DISPATCHED',
          title: '新需求派单',
          content: `需求《${demand.title}》（${demand.address}）已优先派单给您，请尽快响应。`,
        },
        tx,
      );
    }
    return candidates.length;
  }

  // 我的待响应派单
  async mine(electricianId: number) {
    return this.prisma.dispatch.findMany({
      where: { electricianId, status: 'PENDING' },
      orderBy: { dispatchedAt: 'desc' },
      include: {
        demand: {
          select: {
            id: true,
            title: true,
            deviceType: true,
            address: true,
            budget: true,
            deadline: true,
            status: true,
            poolStatus: true,
            lat: true,
            lng: true,
          },
        },
      },
    });
  }

  // 电工拒绝派单
  async reject(id: number, electricianId: number) {
    const dispatch = await this.prisma.dispatch.findUnique({
      where: { id },
    });
    if (!dispatch) throw new NotFoundException('派单不存在');
    if (dispatch.electricianId !== electricianId) {
      throw new ForbiddenException('只能处理派发给自己的派单');
    }
    if (dispatch.status !== 'PENDING') {
      throw new BadRequestException('该派单已处理');
    }
    return this.prisma.dispatch.update({
      where: { id },
      data: { status: 'REJECTED', respondedAt: new Date() },
    });
  }

  // 超时转池（幂等）：PENDING 派单全失效 + 需求置 IN_POOL + 通知其余候选电工
  async expireForDemand(demandId: number) {
    await this.prisma.$transaction(async (tx) => {
      const demand = await tx.demand.findUnique({ where: { id: demandId } });
      if (!demand) return;
      if (demand.status !== 'OPEN' || demand.poolStatus !== 'DISPATCHING') {
        return; // 已接单/已取消/已进池：无需处理
      }
      await tx.dispatch.updateMany({
        where: { demandId, status: 'PENDING' },
        data: { status: 'EXPIRED', respondedAt: new Date() },
      });
      await tx.demand.update({
        where: { id: demandId },
        data: { poolStatus: 'IN_POOL', openPoolAt: new Date() },
      });
      // 通知其余候选电工（Top-10 减去已派单者）
      const dispatched = await tx.dispatch.findMany({
        where: { demandId },
        select: { electricianId: true },
      });
      const dispatchedIds = new Set(dispatched.map((d) => d.electricianId));
      const candidates = await this.matching.matchForDemand(demand, 10);
      for (const c of candidates) {
        if (dispatchedIds.has(c.electricianId)) continue;
        await this.notifications.create(
          {
            userId: c.electricianId,
            type: 'DEMAND_IN_POOL',
            title: '新需求进入抢单池',
            content: `需求《${demand.title}》已进入抢单池，先到先得，快去抢单吧。`,
          },
          tx,
        );
      }
    });
  }

  // 是否已超过派单响应时限
  isExpired(dispatchedAt: Date): boolean {
    return (
      Date.now() - dispatchedAt.getTime() > this.timeoutMinutes() * 60000
    );
  }

  // cron 兜底清扫：扫描全部超时派单需求逐个转池
  async sweepExpired() {
    const due = await this.prisma.demand.findMany({
      where: {
        poolStatus: 'DISPATCHING',
        status: 'OPEN',
        createdAt: {
          lte: new Date(Date.now() - this.timeoutMinutes() * 60000),
        },
      },
      select: { id: true },
    });
    for (const d of due) {
      try {
        await this.expireForDemand(d.id);
      } catch {
        /* 吞错：懒过期会再触发，SQLite 并发写偶发 BUSY 可接受 */
      }
    }
  }

  private topN(): number {
    const v = Number(process.env.DISPATCH_TOP_N);
    return Number.isInteger(v) && v > 0 ? v : 3;
  }

  private timeoutMinutes(): number {
    const v = Number(process.env.DISPATCH_TIMEOUT_MINUTES);
    return Number.isFinite(v) && v > 0 ? v : 30;
  }

  private scanIntervalSeconds(): number {
    const v = Number(process.env.DISPATCH_SCAN_SECONDS);
    return Number.isFinite(v) && v > 0 ? v : 30;
  }
}
