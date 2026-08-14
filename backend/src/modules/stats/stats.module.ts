import { Module } from '@nestjs/common';
import { WithdrawalsModule } from '../withdrawals/withdrawals.module';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';

@Module({
  imports: [WithdrawalsModule],
  controllers: [StatsController],
  providers: [StatsService],
})
export class StatsModule {}
