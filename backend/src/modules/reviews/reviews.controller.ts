import { Body, Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { CreateReviewDto } from './dto/create-review.dto';
import { ReviewsService } from './reviews.service';

@Controller('orders/:orderId/reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Post()
  create(
    @Param('orderId', ParseIntPipe) orderId: number,
    @CurrentUser('sub') reviewerId: number,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewsService.create(orderId, reviewerId, dto);
  }

  @Get()
  list(@Param('orderId', ParseIntPipe) orderId: number) {
    return this.reviewsService.listByOrder(orderId);
  }
}
