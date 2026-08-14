import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { CreateWithdrawalDto } from './dto/create-withdrawal.dto';
import { WithdrawalsService } from './withdrawals.service';

@Controller('withdrawals')
export class WithdrawalsController {
  constructor(private readonly withdrawalsService: WithdrawalsService) {}

  @Roles('ELECTRICIAN')
  @Get('mine')
  mine(@CurrentUser('sub') userId: number) {
    return this.withdrawalsService.mine(userId);
  }

  @Roles('ELECTRICIAN')
  @Post('mine')
  request(
    @CurrentUser('sub') userId: number,
    @Body() dto: CreateWithdrawalDto,
  ) {
    return this.withdrawalsService.request(userId, dto);
  }
}
