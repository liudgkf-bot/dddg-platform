import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { phoneMask } from '../../common/phone-mask';

// 智能匹配引擎 v2（阶段三）：
//   技能过滤（设备类型 ↔ 证书类型）→ Haversine 距离 → 多因子加权排序：
//     score = w1×距离分 + w2×信用分 + w3×响应速度分 + w4×负载均衡分
//   - 距离分：≤5km=100 / ≤10km=70 / ≤20km=40 / 否则 0
//   - 信用分：评价体系信用分原值（0-100）
//   - 响应速度分：历史工单 (acceptedAt − demand.createdAt) 均值分钟，clamp(100−均值, 0, 100)；无历史默认 30 分钟
//   - 负载分：近 14 天活跃工单数 n → max(0, 100 − n×20)，均衡接单量
//   权重经 env 可配（MATCH_W_*），自动归一化。数据量小直接在 SQL 层拉取后内存计算；
//   量起来后迁移 Redis GEO 半径搜索（见架构文档）。
interface MatchWeights {
  distance: number;
  credit: number;
  response: number;
  load: number;
}

@Injectable()
export class MatchingService {
  constructor(private readonly prisma: PrismaService) {}

  async matchCandidates(demandId: number, limit = 20) {
    const demand = await this.prisma.demand.findUnique({
      where: { id: demandId },
    });
    if (!demand) throw new NotFoundException('需求不存在');

    const electricians = await this.findEligibleElectricians(demand.deviceType);
    const candidates = await this.scoreCandidates(demand, electricians, limit);

    return {
      demandId,
      deviceType: demand.deviceType,
      address: demand.address,
      poolStatus: demand.poolStatus,
      candidateCount: candidates.length,
      candidates,
    };
  }

  // 按需求参数匹配候选（派单/转池复用）：
  // 不按 demandId 查库，供「需求创建事务内」调用（事务未提交前其它连接看不到新需求行）
  async matchForDemand(
    demand: { deviceType: string; lat: number; lng: number },
    limit: number,
  ) {
    const electricians = await this.findEligibleElectricians(demand.deviceType);
    return this.scoreCandidates(demand, electricians, limit);
  }

  // 前 N 名候选电工 id（派单用）
  async topCandidateIds(demandId: number, topN: number): Promise<number[]> {
    const demand = await this.prisma.demand.findUnique({
      where: { id: demandId },
    });
    if (!demand) throw new NotFoundException('需求不存在');
    return (await this.matchForDemand(demand, topN)).map(
      (c) => c.electricianId,
    );
  }

  // 1. 技能过滤：证书类型需覆盖需求设备类型（BOTH 通吃）+ 资质已通过
  private findEligibleElectricians(deviceType: string) {
    const certTypes =
      deviceType === 'TRANSFORMER'
        ? ['TRANSFORMER', 'BOTH']
        : ['CHARGING_PILE', 'BOTH'];
    return this.prisma.electricianProfile.findMany({
      where: { status: 'APPROVED', certType: { in: certTypes } },
      include: { user: { select: { id: true, name: true, phone: true } } },
    });
  }

  // 2. 距离 + 多因子评分（响应速度/接单量批量查询，避免 N+1）
  private async scoreCandidates(
    demand: { lat: number; lng: number },
    electricians: Awaited<
      ReturnType<MatchingService['findEligibleElectricians']>
    >,
    limit: number,
  ) {
    const withDistance = electricians
      .filter((e) => e.lat != null && e.lng != null)
      .map((e) => ({
        electricianId: e.userId,
        name: e.user.name,
        phone: phoneMask(e.user.phone), // 阶段四隐私合规：候选未建立业务关系，一律脱敏
        certType: e.certType,
        skills: e.skills,
        creditScore: e.creditScore,
        distanceKm:
          Math.round(
            this.haversine(demand.lat, demand.lng, e.lat!, e.lng!) * 100,
          ) / 100,
      }));

    const ids = withDistance.map((c) => c.electricianId);
    const weights = this.weights();

    // 响应速度：取原始行在 JS 算均值（Prisma groupBy 的 _avg 无法聚合日期差）
    const orderRows = await this.prisma.order.findMany({
      where: { electricianId: { in: ids }, status: { not: 'CANCELLED' } },
      select: {
        electricianId: true,
        acceptedAt: true,
        demand: { select: { createdAt: true } },
      },
    });
    const meanMinutes = new Map<number, number>();
    for (const row of orderRows) {
      const minutes =
        (row.acceptedAt.getTime() - row.demand.createdAt.getTime()) / 60000;
      const cur = meanMinutes.get(row.electricianId);
      if (cur === undefined) {
        meanMinutes.set(row.electricianId, minutes);
      } else {
        meanMinutes.set(row.electricianId, cur + minutes);
      }
    }
    const countRows = await this.prisma.order.groupBy({
      by: ['electricianId'],
      where: { electricianId: { in: ids } },
      _count: true,
    });
    const orderCount = new Map(
      countRows.map((r) => [r.electricianId, r._count]),
    );

    // 负载均衡：近 14 天活跃工单数
    const since = new Date(Date.now() - 14 * 24 * 3600 * 1000);
    const recentRows = await this.prisma.order.groupBy({
      by: ['electricianId'],
      where: {
        electricianId: { in: ids },
        status: { not: 'CANCELLED' },
        createdAt: { gte: since },
      },
      _count: true,
    });
    const recentCount = new Map(
      recentRows.map((r) => [r.electricianId, r._count]),
    );

    return withDistance
      .map((c) => {
        const total = meanMinutes.get(c.electricianId);
        const n = orderCount.get(c.electricianId) ?? 0;
        const responseMinutes =
          total !== undefined && n > 0
            ? Math.round((total / n) * 10) / 10
            : null;
        const distanceScore = this.distanceScore(c.distanceKm);
        const responseScore = this.clamp(
          100 - (responseMinutes ?? 30),
          0,
          100,
        );
        const loadScore = Math.max(0, 100 - (recentCount.get(c.electricianId) ?? 0) * 20);
        const score =
          Math.round(
            (weights.distance * distanceScore +
              weights.credit * c.creditScore +
              weights.response * responseScore +
              weights.load * loadScore) *
              100,
          ) / 100;
        return {
          ...c,
          responseMinutes,
          recentOrders: recentCount.get(c.electricianId) ?? 0,
          score,
        };
      })
      // 综合分降序；同分按距离近、信用高排序（确定性）
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.distanceKm - b.distanceKm ||
          b.creditScore - a.creditScore,
      )
      .slice(0, limit);
  }

  // 匹配权重（env 可配，自动归一化，防止配置失真）
  private weights(): MatchWeights {
    const num = (key: string, dft: number) => {
      const v = Number(process.env[key]);
      return Number.isFinite(v) && v > 0 ? v : dft;
    };
    const raw = {
      distance: num('MATCH_W_DISTANCE', 0.35),
      credit: num('MATCH_W_CREDIT', 0.25),
      response: num('MATCH_W_RESPONSE', 0.2),
      load: num('MATCH_W_LOAD', 0.2),
    };
    const sum = raw.distance + raw.credit + raw.response + raw.load;
    return {
      distance: raw.distance / sum,
      credit: raw.credit / sum,
      response: raw.response / sum,
      load: raw.load / sum,
    };
  }

  // 距离分级评分：越近分越高
  private distanceScore(km: number): number {
    if (km <= 5) return 100;
    if (km <= 10) return 70;
    if (km <= 20) return 40;
    return 0;
  }

  private clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
  }

  // Haversine 公式：两点球面距离（公里）
  private haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }
}
