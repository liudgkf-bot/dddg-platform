import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

// 全局数据库模块：任何模块均可直接注入 PrismaService
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class DatabaseModule {}
