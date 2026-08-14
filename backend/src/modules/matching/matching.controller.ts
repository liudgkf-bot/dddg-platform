import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { MatchingService } from './matching.service';

// 匹配接口挂载在 demands 资源下：GET /demands/:id/match
@Controller('demands')
export class MatchingController {
  constructor(private readonly matchingService: MatchingService) {}

  @Get(':id/match')
  match(@Param('id', ParseIntPipe) id: number) {
    return this.matchingService.matchCandidates(id);
  }
}
