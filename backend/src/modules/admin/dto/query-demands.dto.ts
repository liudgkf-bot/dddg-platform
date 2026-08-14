import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

// 管理端需求列表查询：分页 + 状态筛选
// （whitelist:true 下 query 参数必须显式声明，否则被剥离）
export class QueryDemandsDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  status?: string;
}
