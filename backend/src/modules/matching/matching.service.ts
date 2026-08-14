import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';

// 智能匹配引擎 v1：
//   技能过滤（设备类型 ↔ 证书类型）→ Haversine 距离计算 → 距离优先、信用分次级排序
//   数据量小直接在 SQL 层拉取后内存计算；量起来后迁移 Redis GEO（见架构文档）
@Injectable()
export class MatchingService {
  constructor(private readonly prisma: PrismaService) {}

  async matchCandidates(demandId: number, limit = 20) {
    const demand = await this.prisma.demand.findUnique({
      where: { id: demandId },
    });
    if (!demand) throw new NotFoundException('需求不存在');

    // 1. 技能过滤：证书类型需覆盖需求设备类型（BOTH 通吃）
    const certTypes =
      demand.deviceType === 'TRANSFORMER'
        ? ['TRANSFORMER', 'BOTH']
        : ['CHARGING_PILE', 'BOTH'];

    const electricians = await this.prisma.electricianProfile.findMany({
      where: {
        status: 'APPROVED',
        certType: { in: certTypes },
      },
      include: {
        user: { select: { id: true, name: true, phone: true } },
      },
    });

    // 2. 距离计算 + 排序（距离升序，信用分降序）
    const candidates = electricians
      .filter((e) => e.lat != null && e.lng != null)
      .map((e) => ({
        electricianId: e.userId,
        name: e.user.name,
        phone: e.user.phone,
        certType: e.certType,
        skills: e.skills,
        creditScore: e.creditScore,
        distanceKm: Math.round(this.haversine(demand.lat, demand.lng, e.lat!, e.lng!) * 100) / 100,
      }))
      .sort(
        (a, b) => a.distanceKm - b.distanceKm || b.creditScore - a.creditScore,
      )
      .slice(0, limit);

    return {
      demandId,
      deviceType: demand.deviceType,
      address: demand.address,
      candidateCount: candidates.length,
      candidates,
    };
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
