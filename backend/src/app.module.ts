import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DatabaseModule } from './common/database.module';
import { JwtAuthGuard } from './common/jwt-auth.guard';
import { RolesGuard } from './common/roles.guard';
import { AdminModule } from './modules/admin/admin.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { DemandsModule } from './modules/demands/demands.module';
import { DispatchesModule } from './modules/dispatches/dispatches.module';
import { HealthModule } from './modules/health/health.module';
import { LbsModule } from './modules/lbs/lbs.module';
import { MatchingModule } from './modules/matching/matching.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrdersModule } from './modules/orders/orders.module';
import { SettlementsModule } from './modules/settlements/settlements.module';
import { StatsModule } from './modules/stats/stats.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { UsersModule } from './modules/users/users.module';
import { WithdrawalsModule } from './modules/withdrawals/withdrawals.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.registerAsync({
      global: true,
      useFactory: () => ({
        secret: process.env.JWT_SECRET ?? 'dev-secret',
        signOptions: { expiresIn: '7d' as const },
      }),
    }),
    ScheduleModule.forRoot(),
    // 接口限流（阶段四）：内存存储单实例够用；生产多实例换 Redis 存储仅改注入
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: Number(config.get('THROTTLE_TTL_SECONDS') ?? 60) * 1000,
            limit: Number(config.get('THROTTLE_LIMIT') ?? 100),
          },
        ],
      }),
    }),
    DatabaseModule,
    NotificationsModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    DemandsModule,
    MatchingModule,
    DispatchesModule,
    OrdersModule,
    SettlementsModule,
    AdminModule,
    UploadsModule,
    LbsModule,
    WithdrawalsModule,
    StatsModule,
  ],
  providers: [
    // 全局守卫顺序：先限流（未登录请求也计入配额），再 JWT 鉴权，后角色校验
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
