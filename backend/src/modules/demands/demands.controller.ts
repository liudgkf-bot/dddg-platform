import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { DemandsService } from './demands.service';
import { CreateDemandDto } from './dto/create-demand.dto';
import { UpdateDemandDto } from './dto/update-demand.dto';

@Controller('demands')
export class DemandsController {
  constructor(private readonly demandsService: DemandsService) {}

  @Roles('CUSTOMER')
  @Post()
  create(@CurrentUser('sub') customerId: number, @Body() dto: CreateDemandDto) {
    return this.demandsService.create(customerId, dto);
  }

  @Get()
  findAll(@Query('deviceType') deviceType?: string) {
    return this.demandsService.findAll(deviceType);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') requesterId: number,
  ) {
    return this.demandsService.findOne(id, requesterId);
  }

  @Roles('CUSTOMER')
  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') customerId: number,
    @Body() dto: UpdateDemandDto,
  ) {
    return this.demandsService.update(id, customerId, dto);
  }

  @Roles('CUSTOMER')
  @Post(':id/cancel')
  cancel(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('sub') customerId: number,
  ) {
    return this.demandsService.cancel(id, customerId);
  }
}
