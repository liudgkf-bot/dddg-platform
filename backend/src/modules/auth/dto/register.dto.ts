import { IsIn, IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';

export class RegisterDto {
  @Matches(/^1[3-9]\d{9}$/, { message: '手机号格式不正确' })
  phone: string;

  @IsString()
  @MinLength(6, { message: '密码至少 6 位' })
  password: string;

  @IsString()
  @IsNotEmpty({ message: '姓名不能为空' })
  name: string;

  // 管理员账号由 seed 脚本创建，开放注册仅限两种角色
  @IsIn(['CUSTOMER', 'ELECTRICIAN'], { message: '角色只能是 CUSTOMER 或 ELECTRICIAN' })
  role: string;
}
