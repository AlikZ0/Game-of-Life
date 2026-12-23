import { Module, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import configuration from './config/configuration';
import { validateEnv } from './config/env.validation';
import { JwtAuthGuard } from './modules/auth/infrastructure/jwt-auth.guard';
import { PrismaModule } from './infra/prisma/prisma.module';
import { BullRootModule } from './infra/redis/bull.module';
import { RedisModule } from './infra/redis/redis.module';
import { RedisService } from './infra/redis/redis.service';
import { RedisThrottlerStorage } from './infra/throttler/redis-throttler.storage';
import { MetricsInterceptor } from './observability/metrics/metrics.interceptor';
import { MetricsModule } from './observability/metrics/metrics.module';

import { AchievementsModule } from './modules/achievements/achievements.module';
import { AiCoachModule } from './modules/ai-coach/ai-coach.module';
import { AuthModule } from './modules/auth/auth.module';
import { BossesModule } from './modules/bosses/bosses.module';
import { CharacterModule } from './modules/character/character.module';
import { EconomyModule } from './modules/economy/economy.module';
import { HealthModule } from './modules/health/health.module';
import { MonetizationModule } from './modules/monetization/monetization.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { QuestsModule } from './modules/quests/quests.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SkillsModule } from './modules/skills/skills.module';
import { SocialModule } from './modules/social/social.module';
import { StatsModule } from './modules/stats/stats.module';
import { StreaksModule } from './modules/streaks/streaks.module';

@Module({
  imports: [
    // ── Platform ──────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        forRoutes: [{ path: '{*path}', method: RequestMethod.ALL }],
        pinoHttp: {
          level: config.get<string>('app.logLevel', 'info'),
          autoLogging: true,
          // Never log bearer tokens or cookies.
          redact: ['req.headers.authorization', 'req.headers.cookie'],
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService, RedisService],
      useFactory: (config: ConfigService, redis: RedisService) => ({
        throttlers: [
          {
            ttl: config.get<number>('throttle.ttl', 60) * 1000,
            limit: config.get<number>('throttle.limit', 120),
          },
        ],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
    ScheduleModule.forRoot(),
    BullRootModule,
    PrismaModule,
    RedisModule,
    MetricsModule,

    // ── Bounded contexts ─────────────────────────────────
    AuthModule,
    CharacterModule,
    SkillsModule,
    QuestsModule,
    BossesModule,
    StreaksModule,
    AchievementsModule,
    EconomyModule,
    StatsModule,
    AiCoachModule,
    SocialModule,
    NotificationsModule,
    MonetizationModule,
    RealtimeModule,
    HealthModule,
  ],
  providers: [
    // Global rate limiting; first, so rejected tokens are limited as well
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Global JWT authentication (routes opt out with @Public())
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // Prometheus HTTP metrics for every request
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
  ],
})
export class AppModule {}
