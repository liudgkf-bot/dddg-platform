import { Injectable } from '@nestjs/common';

// 支付渠道抽象：当前无微信/支付宝商户号，使用 Mock 模拟支付；
// 后续接入真实网关时，实现 PaymentProvider 接口并在模块中替换注入即可
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface PayRequest {
  settlementId: number;
  orderId: number;
  amount: number;
}

export interface PayResult {
  success: boolean;
  method: string;
  transactionId?: string;
}

export interface PaymentProvider {
  pay(req: PayRequest): Promise<PayResult>;
}

@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  async pay(_req: PayRequest): Promise<PayResult> {
    return { success: true, method: 'MOCK' };
  }
}
