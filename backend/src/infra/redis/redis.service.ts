import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Shared Redis connection (separate from BullMQ's own connections) used for
 * readiness checks and general caching. Fails fast rather than queuing commands
 * offline so a health probe reflects reality.
 */
@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  constructor(config: ConfigService) {
    super({
      host: config.get<string>('redis.host', 'localhost'),
      port: config.get<number>('redis.port', 6379),
      password: config.get<string>('redis.password'),
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    this.on('error', (err) => this.logger.debug(err.message));
  }

  /** Without a listener ioredis prints every reconnect attempt. */
  private readonly logger = new Logger(RedisService.name);

  /**
   * Resolves once commands can be sent, or after `timeoutMs` at the latest.
   * Needed because the connection is lazy and nothing is queued before it.
   */
  async whenReady(timeoutMs = 2000): Promise<void> {
    if (this.status === 'ready') return;
    if (this.status === 'wait' || this.status === 'end') {
      await this.connect().catch(() => undefined);
      return;
    }
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.off('ready', done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      this.once('ready', done);
    });
  }

  /** Ping with a short timeout; returns true only if Redis answers. */
  async isHealthy(): Promise<boolean> {
    try {
      await this.whenReady();
      const pong = await this.ping();
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.status === 'wait') this.disconnect();
    else await this.quit().catch(() => undefined);
  }
}
