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
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { CurrentUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { AuditService } from '../audit/audit.service';
import { QueryAuditLogsDto } from '../audit/dto/query-audit-logs.dto';
import { ProcessWithdrawalDto } from '../withdrawals/dto/process-withdrawal.dto';
import { AdminService } from './admin.service';
import { QueryDemandsDto } from './dto/query-demands.dto';
import { QueryWithdrawalsDto } from './dto/query-withdrawals.dto';

// 管理后台接口：整个控制器仅 ADMIN 角色可访问
@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly audit: AuditService,
  ) {}

  @Get('electricians/pending')
  pendingElectricians(@Query() query: PaginationQueryDto) {
    return this.adminService.pendingElectricians(query);
  }

  @Post('electricians/:id/approve')
  approve(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
  ) {
    return this.adminService.approve(id, adminId);
  }

  @Post('electricians/:id/reject')
  reject(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
  ) {
    return this.adminService.reject(id, adminId);
  }

  @Get('demands')
  listDemands(@Query() query: QueryDemandsDto) {
    return this.adminService.listDemands(query);
  }

  @Post('demands/:id/offline')
  offlineDemand(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
  ) {
    return this.adminService.offlineDemand(id, adminId);
  }

  // 恢复上架：已下架需求重新上架并直接进入抢单池（阶段四）
  @Post('demands/:id/restore')
  restoreDemand(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
  ) {
    return this.adminService.restoreDemand(id, adminId);
  }

  // 催单转池：手动把派单中需求转入抢单池（阶段三）
  @Post('demands/:id/force-pool')
  forcePool(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
  ) {
    return this.adminService.forcePool(id, adminId);
  }

  @Get('orders')
  listOrders(@Query() query: PaginationQueryDto) {
    return this.adminService.listOrders(query);
  }

  @Get('withdrawals')
  listWithdrawals(@Query() query: QueryWithdrawalsDto) {
    return this.adminService.listWithdrawals(query);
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
  listReviews(@Query() query: PaginationQueryDto) {
    return this.adminService.listReviews(query);
  }

  @Delete('reviews/:id')
  deleteReview(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') adminId: number,
  ) {
    return this.adminService.deleteReview(id, adminId);
  }

  // 审计日志（阶段四）：分页 + action/adminId 过滤
  @Get('audit-logs')
  auditLogs(@Query() query: QueryAuditLogsDto) {
    return this.audit.list(query);
  }

  // 孤儿上传文件清理（阶段四）：管理员手动触发
  @Post('uploads/cleanup')
  cleanupUploads(@CurrentUser('sub') adminId: number) {
    return this.adminService.cleanupUploads(adminId);
  }

  @Get('stats')
  stats() {
    return this.adminService.stats();
  }
}
