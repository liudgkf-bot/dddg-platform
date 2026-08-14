import { Type } from 'class-transformer';
import { IsNumber, Max, Min } from 'class-validator';

// 电工上报当前位置（浏览器 GPS）
export class UpdateLocationDto {
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number;
}
