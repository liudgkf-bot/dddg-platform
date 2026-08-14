import { IsString, Matches, MinLength } from 'class-validator';

export class LoginDto {
  @Matches(/^1[3-9]\d{9}$/, { message: '手机号格式不正确' })
  phone: string;

  @IsString()
  @MinLength(6, { message: '密码至少 6 位' })
  password: string;
}
