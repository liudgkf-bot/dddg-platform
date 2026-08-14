import { Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  mine(@CurrentUser('sub') userId: number) {
    return this.notificationsService.mine(userId);
  }

  @Post('read-all')
  readAll(@CurrentUser('sub') userId: number) {
    return this.notificationsService.readAll(userId);
  }

  @Post(':id/read')
  read(
    @CurrentUser('sub') userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notificationsService.read(userId, id);
  }
}
