import { Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

// 编辑需求：全部字段可选，配合全局 ValidationPipe whitelist 支持部分更新
export class UpdateDemandDto {
  @IsOptional()
  @IsIn(['TRANSFORMER', 'CHARGING_PILE'], { message: '设备类型只能是变压器或充电桩' })
  deviceType?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  photos?: string; // 照片 URL，逗号分隔

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  budget?: number;

  @IsOptional()
  @IsString()
  deadline?: string; // ISO 日期字符串
}
