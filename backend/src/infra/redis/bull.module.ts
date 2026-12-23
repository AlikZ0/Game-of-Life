import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';

/** BullMQ connection settings, shared by the API and the worker. */
export const BullRootModule = BullModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    connection: {
      host: config.get<string>('redis.host', 'localhost'),
      port: config.get<number>('redis.port', 6379),
      password: config.get<string>('redis.password'),
    },
  }),
});
