import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { UpdateLocationDto } from './dto/update-location.dto';
import { UpsertProfileDto } from './dto/upsert-profile.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async me(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phone: true,
        name: true,
        role: true,
        createdAt: true,
        electricianProfile: true,
      },
    });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  // 提交/更新电工资质档案，提交后需管理员重新审核
  async upsertProfile(userId: number, dto: UpsertProfileDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('用户不存在');
    if (user.role !== 'ELECTRICIAN') {
      throw new ForbiddenException('仅电工可维护资质档案');
    }

    const data = {
      certNo: dto.certNo,
      certType: dto.certType,
      certPhoto: dto.certPhoto ?? null,
      skills: dto.skills ?? null,
      lat: dto.lat ?? undefined,
      lng: dto.lng ?? undefined,
      status: 'PENDING',
      verifiedAt: null,
    };
    return this.prisma.electricianProfile.upsert({
      where: { userId },
      update: data,
      create: { userId, ...data },
    });
  }

  // 更新电工当前位置（接单大厅与匹配引擎使用）
  async updateLocation(userId: number, dto: UpdateLocationDto) {
    const profile = await this.prisma.electricianProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw new NotFoundException('请先提交电工资质档案');

    return this.prisma.electricianProfile.update({
      where: { userId },
      data: { lat: dto.lat, lng: dto.lng },
    });
  }
}
