import { Body, Controller, Post } from '@nestjs/common';
import { GeocodeDto } from './dto/geocode.dto';
import { LbsService } from './lbs.service';

@Controller('lbs')
export class LbsController {
  constructor(private readonly lbsService: LbsService) {}

  @Post('geocode')
  geocode(@Body() dto: GeocodeDto) {
    return this.lbsService.geocode(dto.address);
  }
}
