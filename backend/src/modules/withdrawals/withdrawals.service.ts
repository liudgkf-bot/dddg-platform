import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateWithdrawalDto } from './dto/create-withdrawal.dto';
import { ProcessWithdrawalDto } from './dto/process-withdrawal.dto';

type DbClient = Prisma.TransactionClient | PrismaService;

@Injectable()
export class WithdrawalsService {
  // 进程内互斥队列：SQLite 无行锁，防同一电工并发申请导致超提。
  // 单进程部署下有效；多实例部署时需换分布式锁（阶段三）。
  private locks = new Map<number, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // 可提现余额 = 已支付且未挂提现单的所得 − 待审核提现金额
  async getBalance(electricianId: number, client: DbClient = this.prisma) {
    const [paid, requested] = await Promise.all([
      client.settlement.aggregate({
        where: { order: { electricianId }, status: 'PAID', withdrawalId: null },
        _sum: { electricianAmount: true },
      }),
      client.withdrawal.aggregate({
        where: { electricianId, status: 'REQUESTED' },
        _sum: { amount: true },
      }),
    ]);
    const balance =
      (paid._sum.electricianAmount ?? 0) - (requested._sum.amount ?? 0);
    return Math.round(balance * 100) / 100;
  }

  // 我的提现：余额 + 提现记录
  async mine(electricianId: number) {
    const [balance, list] = await Promise.all([
      this.getBalance(electricianId),
      this.prisma.withdrawal.findMany({
        where: { electricianId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    return { balance, list };
  }

  // 提现申请：互斥 + 事务内重校验余额（防超提）。
  // REQUESTED 金额已从余额公式中扣减（getBalance 减去 ΣREQUESTED），
  // 结算单挂载延后到审核通过，避免「挂载 + 扣减」双倍计算。
  request(electricianId: number, dto: CreateWithdrawalDto) {
    return this.withLock(electricianId, () =>
      this.prisma.$transaction(async (tx) => {
        const balance = await this.getBalance(electricianId, tx);
        const amount = dto.amount ?? balance;
        if (amount <= 0) throw new BadRequestException('可提现余额不足');
        if (amount > balance) {
          throw new BadRequestException(
            `可提现余额不足（当前 ¥${balance.toFixed(2)}）`,
          );
        }
        const withdrawal = await tx.withdrawal.create({
          data: { electricianId, amount },
        });
        await this.notifications.create(
          {
            userId: electricianId,
            type: 'WITHDRAWAL_REQUESTED',
            title: '提现申请已提交',
            content: `您的提现申请（¥${amount.toFixed(2)}）已提交，待平台审核。`,
          },
          tx,
        );
        return withdrawal;
      }),
    );
  }

  // 审核通过：打款（当前为线下打款，仅记账）+ 挂载结算单（审计与防重复入池）
  async approve(id: number, adminId: number) {
    return this.prisma.$transaction(async (tx) => {
      const withdrawal = await tx.withdrawal.findUnique({ where: { id } });
      if (!withdrawal) throw new NotFoundException('提现单不存在');
      if (withdrawal.status !== 'REQUESTED') {
        throw new BadRequestException('该提现单已处理');
      }
      const updated = await tx.withdrawal.update({
        where: { id },
        data: {
          status: 'PAID',
          processedBy: adminId,
          processedAt: new Date(),
        },
      });
      // 打款完成：当前未挂载的已支付结算单归入该提现单，退出可提现池
      await tx.settlement.updateMany({
        where: {
          order: { electricianId: withdrawal.electricianId },
          status: 'PAID',
          withdrawalId: null,
        },
        data: { withdrawalId: id },
      });
      await this.notifications.create(
        {
          userId: withdrawal.electricianId,
          type: 'WITHDRAWAL_PAID',
          title: '提现成功',
          content: `您的提现申请（¥${withdrawal.amount.toFixed(2)}）已审核通过并打款。`,
        },
        tx,
      );
      await this.audit.create(
        {
          adminId,
          action: 'WITHDRAWAL_APPROVE',
          targetType: 'WITHDRAWAL',
          targetId: id,
          detail: JSON.stringify({
            electricianId: withdrawal.electricianId,
            amount: withdrawal.amount,
          }),
        },
        tx,
      );
      return updated;
    });
  }

  // 审核驳回：REQUESTED 扣减随状态消失自动释放，金额退回可提现余额
  async reject(id: number, adminId: number, dto: ProcessWithdrawalDto) {
    return this.prisma.$transaction(async (tx) => {
      const withdrawal = await tx.withdrawal.findUnique({ where: { id } });
      if (!withdrawal) throw new NotFoundException('提现单不存在');
      if (withdrawal.status !== 'REQUESTED') {
        throw new BadRequestException('该提现单已处理');
      }
      const updated = await tx.withdrawal.update({
        where: { id },
        data: {
          status: 'REJECTED',
          note: dto.note,
          processedBy: adminId,
          processedAt: new Date(),
        },
      });
      await this.notifications.create(
        {
          userId: withdrawal.electricianId,
          type: 'WITHDRAWAL_REJECTED',
          title: '提现申请被驳回',
          content: `您的提现申请（¥${withdrawal.amount.toFixed(2)}）被驳回${dto.note ? `：${dto.note}` : ''}，金额已退回可提现余额。`,
        },
        tx,
      );
      await this.audit.create(
        {
          adminId,
          action: 'WITHDRAWAL_REJECT',
          targetType: 'WITHDRAWAL',
          targetId: id,
          detail: JSON.stringify({
            electricianId: withdrawal.electricianId,
            amount: withdrawal.amount,
            note: dto.note ?? null,
          }),
        },
        tx,
      );
      return updated;
    });
  }

  // 进程内互斥：同一电工的提现申请串行执行
  private withLock<T>(key: number, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    this.locks.set(key, run);
    return run.finally(() => {
      if (this.locks.get(key) === run) this.locks.delete(key);
    });
  }
}
