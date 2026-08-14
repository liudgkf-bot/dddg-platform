import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { CreateDemandDto } from './dto/create-demand.dto';
import { UpdateDemandDto } from './dto/update-demand.dto';

@Injectable()
export class DemandsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(customerId: number, dto: CreateDemandDto) {
    return this.prisma.demand.create({
      data: {
        customerId,
        deviceType: dto.deviceType,
        title: dto.title,
        description: dto.description,
        photos: dto.photos,
        address: dto.address,
        lat: dto.lat,
        lng: dto.lng,
        budget: dto.budget,
        deadline: dto.deadline ? new Date(dto.deadline) : null,
      },
    });
  }

  // 需求大厅：仅展示待接单需求，可按设备类型筛选
  async findAll(deviceType?: string) {
    return this.prisma.demand.findMany({
      where: {
        status: 'OPEN',
        ...(deviceType ? { deviceType } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
  }

  async findOne(id: number) {
    const demand = await this.prisma.demand.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        orders: {
          include: {
            electrician: { select: { id: true, name: true, phone: true } },
          },
        },
      },
    });
    if (!demand) throw new NotFoundException('需求不存在');
    return demand;
  }

  // 编辑需求（仅发布者本人、仅待接单状态）
  async update(id: number, customerId: number, dto: UpdateDemandDto) {
    const demand = await this.prisma.demand.findUnique({ where: { id } });
    if (!demand) throw new NotFoundException('需求不存在');
    if (demand.customerId !== customerId) {
      throw new ForbiddenException('只能编辑自己发布的需求');
    }
    if (demand.status !== 'OPEN') {
      throw new BadRequestException('仅待接单状态的需求可编辑');
    }
    return this.prisma.demand.update({
      where: { id },
      data: {
        deviceType: dto.deviceType,
        title: dto.title,
        description: dto.description,
        photos: dto.photos,
        address: dto.address,
        lat: dto.lat,
        lng: dto.lng,
        budget: dto.budget,
        deadline: dto.deadline ? new Date(dto.deadline) : undefined,
      },
    });
  }

  // 需求方撤单（仅待接单状态可撤）
  async cancel(id: number, customerId: number) {
    const demand = await this.prisma.demand.findUnique({ where: { id } });
    if (!demand) throw new NotFoundException('需求不存在');
    if (demand.customerId !== customerId) {
      throw new ForbiddenException('只能撤销自己发布的需求');
    }
    if (demand.status !== 'OPEN') {
      throw new BadRequestException('该需求已有电工接单，无法撤销');
    }
    return this.prisma.demand.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
  }
}
