import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type Redis from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';
import { RedisService } from '../../infra/redis/redis.service';

/**
 * Socket.IO over Redis pub/sub: an event emitted on one API replica reaches
 * clients connected to any other.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly log = new Logger(RedisIoAdapter.name);
  private readonly pub: Redis;
  private readonly sub: Redis;

  constructor(
    app: INestApplicationContext,
    private readonly corsOrigins: string[] | boolean,
  ) {
    super(app);
    // Unlike the shared client, these wait for Redis to come back.
    const options = { enableOfflineQueue: true, maxRetriesPerRequest: null };
    const redis = app.get(RedisService);
    this.pub = redis.duplicate(options);
    this.sub = redis.duplicate(options);
    for (const client of [this.pub, this.sub]) {
      client.on('error', (err) =>
        this.log.warn(`Socket adapter Redis error: ${err.message}`),
      );
    }
  }

  createIOServer(port: number, options?: ServerOptions): Server {
    const server: Server = super.createIOServer(port, {
      ...options,
      cors: { origin: this.corsOrigins, credentials: true },
    });
    server.adapter(createAdapter(this.pub, this.sub));
    return server;
  }

  async dispose(): Promise<void> {
    await super.dispose();
    this.pub.disconnect();
    this.sub.disconnect();
  }
}
