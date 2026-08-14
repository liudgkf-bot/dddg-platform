import { Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { SettlementsService } from './settlements.service';

@Controller('settlements')
export class SettlementsController {
  constructor(private readonly settlementsService: SettlementsService) {}

  @Get('mine')
  mine(@CurrentUser('sub') userId: number) {
    return this.settlementsService.mine(userId);
  }

  @Roles('CUSTOMER')
  @Post(':id/pay')
  pay(
    @CurrentUser('sub') userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.settlementsService.pay(id, userId);
  }
}
