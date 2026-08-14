import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

// 电工资质档案提交/更新
export class UpsertProfileDto {
  @IsString()
  @IsNotEmpty({ message: '证书编号不能为空' })
  certNo: string;

  @IsIn(['TRANSFORMER', 'CHARGING_PILE', 'BOTH'], { message: '证书类型不正确' })
  certType: string;

  @IsOptional()
  @IsString()
  certPhoto?: string;

  @IsOptional()
  @IsString()
  skills?: string;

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
}
