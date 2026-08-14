import {
  Controller,
  Get,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { Public } from '../../common/public.decorator';

// 健康检查（阶段四）：监控探活 + 数据库连通性；@Public 免鉴权
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('数据库不可用');
    }
    return {
      status: 'ok',
      uptime: process.uptime(),
      version: 'v3.1.0',
      timestamp: new Date().toISOString(),
    };
  }
}
