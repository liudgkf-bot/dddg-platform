import { IsOptional, IsString, MaxLength } from 'class-validator';

// 提现审批（驳回时备注原因）
export class ProcessWithdrawalDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}
