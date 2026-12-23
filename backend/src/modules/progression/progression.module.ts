import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { GAMIFICATION_QUEUE } from '../gamification/gamification.constants';
import { MonetizationModule } from '../monetization/monetization.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { SocialModule } from '../social/social.module';
import { ProgressionService } from './application/progression.service';

@Module({
  imports: [
    SocialModule,
    MonetizationModule,
    RealtimeModule,
    BullModule.registerQueue({ name: GAMIFICATION_QUEUE }),
  ],
  providers: [ProgressionService],
  exports: [ProgressionService],
})
export class ProgressionModule {}
