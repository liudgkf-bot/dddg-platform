import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PAYMENT_PROVIDER } from './payment.provider';
import type { PaymentProvider } from './payment.provider';

@Injectable()
export class SettlementsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly payment: PaymentProvider,
    private readonly notifications: NotificationsService,
  ) {}

  // 我的账单：需求方=自己工单的账单（可支付）；电工=自己的所得（可提现）
  async mine(userId: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('用户不存在');

    const where =
      user.role === 'ELECTRICIAN'
        ? { order: { electricianId: userId } }
        : { order: { demand: { customerId: userId } } };

    return this.prisma.settlement.findMany({
      where,
      include: {
        order: { include: { demand: { select: { title: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // 支付（幂等）：仅账单所属需求方可支付，PENDING → PAID
  async pay(settlementId: number, customerId: number) {
    const settlement = await this.prisma.settlement.findUnique({
      where: { id: settlementId },
      include: { order: { include: { demand: true } } },
    });
    if (!settlement) throw new NotFoundException('结算单不存在');
    if (settlement.order.demand.customerId !== customerId) {
      throw new ForbiddenException('无权支付该结算单');
    }
    if (settlement.status === 'PAID') {
      throw new BadRequestException('该结算单已支付，请勿重复操作');
    }

    // 调用支付渠道（当前为 MOCK，同步返回成功）
    const result = await this.payment.pay({
      settlementId: settlement.id,
      orderId: settlement.orderId,
      amount: settlement.amount,
    });

    // 事务：更新账单状态 + 通知电工结算到账
    return this.prisma.$transaction(async (tx) => {
      const paid = await tx.settlement.update({
        where: { id: settlementId },
        data: {
          status: 'PAID',
          paidAt: new Date(),
          paymentMethod: result.method,
        },
      });
      await this.notifications.create(
        {
          userId: settlement.order.electricianId,
          type: 'SETTLEMENT_PAID',
          title: '结算到账',
          content: `工单《${settlement.order.demand.title}》已支付，您应得 ¥${settlement.electricianAmount.toFixed(2)} 已入账，可前往钱包提现。`,
          orderId: settlement.orderId,
        },
        tx,
      );
      return paid;
    });
  }
}
