import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { StatsService } from './stats.service';

// 数据中心：按角色返回个人看板（需求方/电工）
@Controller('stats')
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Get('mine')
  mine(@CurrentUser('sub') userId: number) {
    return this.statsService.mine(userId);
  }
}
