import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { UpdateStatusDto } from './dto/update-status.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Roles('ELECTRICIAN')
  @Post(':demandId/accept')
  accept(
    @Param('demandId', ParseIntPipe) demandId: number,
    @CurrentUser('sub') electricianId: number,
  ) {
    return this.ordersService.accept(demandId, electricianId);
  }

  @Post(':id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') userId: number,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.ordersService.updateStatus(id, userId, dto);
  }

  @Get('mine')
  mine(@CurrentUser('sub') userId: number) {
    return this.ordersService.mine(userId);
  }
}
