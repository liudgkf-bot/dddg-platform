import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

// 管理端提现列表查询：分页 + 状态筛选
export class QueryWithdrawalsDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  status?: string;
}
