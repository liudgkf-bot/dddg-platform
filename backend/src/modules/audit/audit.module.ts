import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';

// 全局审计模块：任何业务模块均可注入 AuditService 写操作日志（路由挂在 AdminController）
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
