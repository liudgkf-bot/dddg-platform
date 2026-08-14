import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { DispatchesService } from '../dispatches/dispatches.service';
import { CreateDemandDto } from './dto/create-demand.dto';
import { UpdateDemandDto } from './dto/update-demand.dto';

@Injectable()
export class DemandsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatches: DispatchesService,
  ) {}

  // 发布需求（阶段三）：事务内创建为派单中 + 匹配 Top-N 派单；无候选电工则直接进抢单池
  async create(customerId: number, dto: CreateDemandDto) {
    const data = {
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
    };
    return this.prisma.$transaction(async (tx) => {
      const demand = await tx.demand.create({
        data: { ...data, poolStatus: 'DISPATCHING' },
      });
      const dispatched = await this.dispatches.dispatchForDemand(tx, demand);
      if (dispatched === 0) {
        return tx.demand.update({
          where: { id: demand.id },
          data: { poolStatus: 'IN_POOL', openPoolAt: new Date() },
        });
      }
      return demand;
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
    const include = {
      customer: { select: { id: true, name: true, phone: true } },
      orders: {
        include: {
          electrician: { select: { id: true, name: true, phone: true } },
        },
      },
    };
    const demand = await this.prisma.demand.findUnique({
      where: { id },
      include,
    });
    if (!demand) throw new NotFoundException('需求不存在');
    // 懒过期：查看需求时顺带把超时未响应的派单需求转入抢单池（幂等；cron 清扫兜底）
    if (
      demand.status === 'OPEN' &&
      demand.poolStatus === 'DISPATCHING' &&
      this.dispatches.isExpired(demand.createdAt)
    ) {
      try {
        await this.dispatches.expireForDemand(id);
        return this.prisma.demand.findUnique({ where: { id }, include });
      } catch {
        /* 吞错：下次访问再触发 */
      }
    }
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

  // 需求方撤单（仅待接单状态可撤；顺带失效待响应派单）
  async cancel(id: number, customerId: number) {
    const demand = await this.prisma.demand.findUnique({ where: { id } });
    if (!demand) throw new NotFoundException('需求不存在');
    if (demand.customerId !== customerId) {
      throw new ForbiddenException('只能撤销自己发布的需求');
    }
    if (demand.status !== 'OPEN') {
      throw new BadRequestException('该需求已有电工接单，无法撤销');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.dispatch.updateMany({
        where: { demandId: id, status: 'PENDING' },
        data: { status: 'EXPIRED', respondedAt: new Date() },
      });
      return tx.demand.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
    });
  }
}
