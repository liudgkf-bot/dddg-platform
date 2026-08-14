import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';

export interface CreateNotificationDto {
  userId: number;
  type: string; // ORDER_ACCEPTED | ORDER_STATUS | ORDER_COMPLETED | SETTLEMENT_PAID | WITHDRAWAL_* | REVIEW_* | PROFILE_*
  title: string;
  content: string;
  orderId?: number;
}

type DbClient = Prisma.TransactionClient | PrismaService;

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  // 支持传入事务客户端，保证通知与业务变更同事务写入
  create(dto: CreateNotificationDto, client: DbClient = this.prisma) {
    return client.notification.create({ data: dto });
  }

  async mine(userId: number) {
    const [list, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { list, unread };
  }

  readAll(userId: number) {
    return this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async read(userId: number, id: number) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId },
    });
    if (!notification) throw new NotFoundException('通知不存在');
    if (notification.readAt) return notification;
    return this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }
}
