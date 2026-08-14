import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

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
    return this.prisma.electricianProfile.update({
      where: { id: profileId },
      data: { status: 'APPROVED', verifiedAt: new Date() },
    });
  }

  async reject(profileId: number) {
    const profile = await this.prisma.electricianProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) throw new NotFoundException('资质档案不存在');
    return this.prisma.electricianProfile.update({
      where: { id: profileId },
      data: { status: 'REJECTED' },
    });
  }
}
