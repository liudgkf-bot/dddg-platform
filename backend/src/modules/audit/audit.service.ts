import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto';

export interface CreateAuditDto {
  adminId: number;
  action: string;
  targetType: string;
  targetId?: number | null;
  detail?: string | null;
}

type DbClient = Prisma.TransactionClient | PrismaService;

// 管理操作审计日志（阶段四）：记录管理员敏感操作，与业务变更同事务写入（复用通知的 dto+tx 模式）
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateAuditDto, client: DbClient = this.prisma) {
    return client.auditLog.create({ data: dto });
  }

  async list(query: QueryAuditLogsDto) {
    const where = {
      ...(query.action ? { action: query.action } : {}),
      ...(query.adminId ? { adminId: query.adminId } : {}),
    };
    const [list, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { admin: { select: { id: true, name: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { list, total, page: query.page, pageSize: query.pageSize };
  }
}
