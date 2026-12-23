import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from '../config/configuration';
import { validateEnv } from '../config/env.validation';
import { PrismaModule } from '../infra/prisma/prisma.module';
import { BullRootModule } from '../infra/redis/bull.module';
import { RedisModule } from '../infra/redis/redis.module';
import { AchievementsModule } from '../modules/achievements/achievements.module';
import { CharacterModule } from '../modules/character/character.module';
import { GAMIFICATION_QUEUE } from '../modules/gamification/gamification.constants';
import { HealthModule } from '../modules/health/health.module';
import { MetricsModule } from '../observability/metrics/metrics.module';
import { GamificationProcessor } from './processors/gamification.processor';

/**
 * Root module for the standalone worker process (see src/worker.ts). Hosts the
 * BullMQ processors for work that shouldn't hold up a request.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnv,
    }),
    BullRootModule,
    BullModule.registerQueue({ name: GAMIFICATION_QUEUE }),
    PrismaModule,
    RedisModule,
    CharacterModule,
    AchievementsModule,
    HealthModule,
    MetricsModule,
  ],
  providers: [GamificationProcessor],
})
export class WorkerModule {}
