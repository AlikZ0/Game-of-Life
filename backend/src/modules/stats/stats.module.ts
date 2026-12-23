import { Module } from '@nestjs/common';
import { StreaksModule } from '../streaks/streaks.module';
import { StatsService } from './application/stats.service';
import { StatsController } from './presentation/stats.controller';

@Module({
  imports: [StreaksModule],
  controllers: [StatsController],
  providers: [StatsService],
  exports: [StatsService],
})
export class StatsModule {}
