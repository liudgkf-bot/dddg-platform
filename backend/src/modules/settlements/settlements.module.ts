import { Module } from '@nestjs/common';
import { SettlementsController } from './settlements.controller';
import { SettlementsService } from './settlements.service';
import { MockPaymentProvider, PAYMENT_PROVIDER } from './payment.provider';

@Module({
  controllers: [SettlementsController],
  providers: [
    SettlementsService,
    // 当前注入 Mock 支付渠道；接入真实网关时替换 useClass
    { provide: PAYMENT_PROVIDER, useClass: MockPaymentProvider },
  ],
})
export class SettlementsModule {}
