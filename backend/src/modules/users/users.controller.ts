import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { Roles } from '../../common/roles.decorator';
import { UpdateLocationDto } from './dto/update-location.dto';
import { UpsertProfileDto } from './dto/upsert-profile.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  me(@CurrentUser('sub') userId: number) {
    return this.usersService.me(userId);
  }

  @Roles('ELECTRICIAN')
  @Put('me/electrician-profile')
  upsertProfile(
    @CurrentUser('sub') userId: number,
    @Body() dto: UpsertProfileDto,
  ) {
    return this.usersService.upsertProfile(userId, dto);
  }

  @Roles('ELECTRICIAN')
  @Post('me/location')
  updateLocation(
    @CurrentUser('sub') userId: number,
    @Body() dto: UpdateLocationDto,
  ) {
    return this.usersService.updateLocation(userId, dto);
  }
}
