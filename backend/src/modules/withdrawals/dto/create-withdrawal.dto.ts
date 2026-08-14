import { Type } from 'class-transformer';
import { IsNumber, IsOptional, Min } from 'class-validator';

// 提现申请：amount 缺省=全额提现
export class CreateWithdrawalDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;
}
