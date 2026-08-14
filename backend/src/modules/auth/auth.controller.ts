import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/public.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

// 登录/注册收紧限流（阶段四）：防撞库/批量注册，默认 1 分钟 10 次
// 装饰器在模块加载期求值，env 由启动进程注入（smoke 经 Start-Process 继承）
const AUTH_THROTTLE = {
  default: {
    ttl: Number(process.env.AUTH_THROTTLE_TTL_MS) || 60000,
    limit: Number(process.env.AUTH_THROTTLE_LIMIT) || 10,
  },
};

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }
}
