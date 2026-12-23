import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type Redis from 'ioredis';
import { RedisService } from '../../infra/redis/redis.service';
import {
  ACHIEVEMENT_UNLOCKED_CHANNEL,
  AchievementUnlockedEvent,
} from '../gamification/gamification.constants';
import { RealtimeGateway } from './realtime.gateway';

/**
 * API-side subscriber that turns worker-published achievement-unlock events
 * (delivered over Redis pub/sub) into real-time WebSocket toasts. Runs only in
 * the API process, which is where the socket connections live.
 */
@Injectable()
export class AchievementRealtimeBridge
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AchievementRealtimeBridge.name);
  private subscriber?: Redis;

  constructor(
    private readonly redis: RedisService,
    private readonly gateway: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    // A dedicated connection: a subscriber can't run normal commands. Unlike the
    // shared client it waits for Redis, and resubscribes after a reconnect.
    this.subscriber = this.redis.duplicate({
      enableOfflineQueue: true,
      maxRetriesPerRequest: null,
    });
    this.subscriber.on('error', (err) => this.logger.debug(err.message));
    this.subscriber.on('message', (channel, message) => {
      if (channel === ACHIEVEMENT_UNLOCKED_CHANNEL) this.onMessage(message);
    });
    // Not awaited: the API starts even while Redis is down.
    this.subscriber
      .subscribe(ACHIEVEMENT_UNLOCKED_CHANNEL)
      .catch((err) =>
        this.logger.warn(`Achievement subscription failed: ${String(err)}`),
      );
  }

  /** Parse a published event and fan it out to the character's socket room. */
  onMessage(raw: string): void {
    let event: AchievementUnlockedEvent;
    try {
      event = JSON.parse(raw) as AchievementUnlockedEvent;
    } catch {
      this.logger.warn('Dropped malformed achievement-unlocked event');
      return;
    }
    if (!event.characterId || !event.achievements?.length) return;
    this.gateway.emitAchievementUnlocked(event.characterId, {
      achievements: event.achievements,
    });
  }

  onModuleDestroy(): void {
    this.subscriber?.disconnect();
  }
}
