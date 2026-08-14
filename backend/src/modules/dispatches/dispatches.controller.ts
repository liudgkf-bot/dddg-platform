import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { DispatchesService } from './dispatches.service';

// 派单接口：仅电工角色；接单统一走既有 POST /orders/:demandId/accept
@Controller('dispatches')
@Roles('ELECTRICIAN')
export class DispatchesController {
  constructor(private readonly dispatches: DispatchesService) {}

  // 我的待响应派单（派单给我）
  @Get('mine')
  mine(@CurrentUser('sub') electricianId: number) {
    return this.dispatches.mine(electricianId);
  }

  // 拒绝派单
  @Post(':id/reject')
  reject(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') electricianId: number,
  ) {
    return this.dispatches.reject(id, electricianId);
  }
}
