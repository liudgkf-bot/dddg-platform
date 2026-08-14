import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PrismaService } from '../../common/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateReviewDto } from './dto/create-review.dto';

type DbClient = Prisma.TransactionClient | PrismaService;

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // 信用分 = 平均评分 × 20（无评价 = 100 满分）；仅电工有信用分档案
  private async recomputeCreditScore(userId: number, client: DbClient) {
    const agg = await client.review.aggregate({
      where: { revieweeId: userId },
      _avg: { score: true },
    });
    const score = agg._avg.score
      ? Math.round(agg._avg.score * 20 * 100) / 100
      : 100;
    const profile = await client.electricianProfile.findUnique({
      where: { userId },
    });
    if (profile) {
      await client.electricianProfile.update({
        where: { userId },
        data: { creditScore: score },
      });
    }
    return score;
  }

  // 双向评价：仅 COMPLETED 工单双方可互评，同一人同一工单仅一次
  async create(orderId: number, reviewerId: number, dto: CreateReviewDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { demand: true },
    });
    if (!order) throw new NotFoundException('工单不存在');
    if (order.status !== 'COMPLETED') {
      throw new BadRequestException('工单完成后才能评价');
    }

    const revieweeId =
      reviewerId === order.demand.customerId
        ? order.electricianId
        : reviewerId === order.electricianId
          ? order.demand.customerId
          : null;
    if (!revieweeId) throw new ForbiddenException('仅工单双方可评价');

    const existing = await this.prisma.review.findUnique({
      where: { orderId_reviewerId: { orderId, reviewerId } },
    });
    if (existing) throw new BadRequestException('您已评价过该工单');

    // 事务：创建评价 + 重算信用分 + 通知被评价方
    return this.prisma.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          orderId,
          reviewerId,
          revieweeId,
          score: dto.score,
          comment: dto.comment,
        },
      });
      await this.recomputeCreditScore(revieweeId, tx);
      await this.notifications.create(
        {
          userId: revieweeId,
          type: 'REVIEW_RECEIVED',
          title: '收到新评价',
          content: `您在工单《${order.demand.title}》中收到 ${dto.score} 星评价${dto.comment ? `：${dto.comment}` : ''}。`,
          orderId,
        },
        tx,
      );
      return review;
    });
  }

  // 工单评价列表（双方可见）
  listByOrder(orderId: number) {
    return this.prisma.review.findMany({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
      include: {
        reviewer: { select: { id: true, name: true } },
        reviewee: { select: { id: true, name: true } },
      },
    });
  }

  // 管理端：全量评价（恶意差评申诉监管），分页返回（阶段四）
  async listAll(query: PaginationQueryDto) {
    const [list, total] = await Promise.all([
      this.prisma.review.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          order: { select: { id: true, demand: { select: { title: true } } } },
          reviewer: { select: { id: true, name: true, phone: true } },
          reviewee: { select: { id: true, name: true, phone: true } },
        },
      }),
      this.prisma.review.count(),
    ]);
    return { list, total, page: query.page, pageSize: query.pageSize };
  }

  // 管理端删除（差评申诉）+ 信用分重算 + 审计
  async adminDelete(id: number, adminId: number) {
    const review = await this.prisma.review.findUnique({ where: { id } });
    if (!review) throw new NotFoundException('评价不存在');
    await this.prisma.$transaction(async (tx) => {
      await tx.review.delete({ where: { id } });
      await this.recomputeCreditScore(review.revieweeId, tx);
      await this.audit.create(
        {
          adminId,
          action: 'REVIEW_DELETE',
          targetType: 'REVIEW',
          targetId: id,
          detail: JSON.stringify({
            orderId: review.orderId,
            reviewerId: review.reviewerId,
            revieweeId: review.revieweeId,
          }),
        },
        tx,
      );
    });
    return { id };
  }
}
