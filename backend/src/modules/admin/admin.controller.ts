import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { ProcessWithdrawalDto } from '../withdrawals/dto/process-withdrawal.dto';
import { AdminService } from './admin.service';

// 管理后台接口：整个控制器仅 ADMIN 角色可访问
@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('electricians/pending')
  pendingElectricians() {
    return this.adminService.pendingElectricians();
  }

  @Post('electricians/:id/approve')
  approve(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.approve(id);
  }

  @Post('electricians/:id/reject')
  reject(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.reject(id);
  }

  @Get('demands')
  listDemands(@Query('status') status?: string) {
    return this.adminService.listDemands(status);
  }

  @Post('demands/:id/offline')
  offlineDemand(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.offlineDemand(id);
  }

  // 催单转池：手动把派单中需求转入抢单池（阶段三）
  @Post('demands/:id/force-pool')
  forcePool(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.forcePool(id);
  }

  @Get('orders')
  listOrders() {
    return this.adminService.listOrders();
  }

  @Get('withdrawals')
  listWithdrawals(@Query('status') status?: string) {
    return this.adminService.listWithdrawals(status);
  }

  @Post('withdrawals/:id/approve')
  approveWithdrawal(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
  ) {
    return this.adminService.approveWithdrawal(id, adminId);
  }

  @Post('withdrawals/:id/reject')
  rejectWithdrawal(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
    @Body() dto: ProcessWithdrawalDto,
  ) {
    return this.adminService.rejectWithdrawal(id, adminId, dto);
  }

  @Get('reviews')
  listReviews() {
    return this.adminService.listReviews();
  }

  @Delete('reviews/:id')
  deleteReview(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.deleteReview(id);
  }

  @Get('stats')
  stats() {
    return this.adminService.stats();
  }
}
