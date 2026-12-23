import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { RedisService } from '../redis/redis.service';

// Counts a hit and, once over the limit, blocks the key for blockDuration.
// Returns [hits, ttl left ms, blocked 0/1, block left ms].
const HIT_SCRIPT = `
local blocked = redis.call('PTTL', KEYS[2])
if blocked > 0 then
  return {tonumber(ARGV[2]) + 1, math.max(redis.call('PTTL', KEYS[1]), 0), 1, blocked}
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if hits > tonumber(ARGV[2]) then
  local block = tonumber(ARGV[3])
  if block <= 0 then block = ttl end
  redis.call('SET', KEYS[2], '1', 'PX', math.max(block, 1))
  return {hits, ttl, 1, block}
end
return {hits, ttl, 0, 0}`;

type Increment = ThrottlerStorage['increment'];

/**
 * Rate-limit counters in Redis, so a limit holds across all API replicas. While
 * Redis is down each replica counts on its own instead of dropping the limit.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly fallback = new ThrottlerStorageService();
  private lastWarning = 0;

  constructor(private readonly redis: RedisService) {}

  increment: Increment = async (key, ttl, limit, blockDuration, name) => {
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      const base = `throttle:{${name}:${key}}`;
      const [totalHits, ttlLeft, blocked, blockLeft] = (await this.redis.eval(
        HIT_SCRIPT,
        2,
        `${base}:hits`,
        `${base}:block`,
        ttl,
        limit,
        blockDuration,
      )) as number[];
      return {
        totalHits,
        timeToExpire: Math.ceil(ttlLeft / 1000),
        isBlocked: blocked === 1,
        timeToBlockExpire: Math.ceil(blockLeft / 1000),
      };
    } catch (err) {
      if (Date.now() - this.lastWarning > 60_000) {
        this.lastWarning = Date.now();
        this.logger.warn(`Redis unavailable, limiting locally: ${String(err)}`);
      }
      return this.fallback.increment(key, ttl, limit, blockDuration, name);
    }
  };
}
