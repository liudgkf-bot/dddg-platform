import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../../common/roles.decorator';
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

  @Get('orders')
  listOrders() {
    return this.adminService.listOrders();
  }

  @Get('stats')
  stats() {
    return this.adminService.stats();
  }
}
