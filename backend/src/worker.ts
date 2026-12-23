import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './workers/worker.module';

/**
 * Standalone process entrypoint for background job processing (BullMQ).
 * Deployed separately from the API, so the two scale independently. Its small
 * HTTP server only answers probes (/health, /health/ready) and /metrics.
 */
async function bootstrapWorker() {
  const app = await NestFactory.create(WorkerModule);
  app.enableShutdownHooks();
  const port = app.get(ConfigService).get<number>('app.workerPort', 9464);
  await app.listen(port);
  new Logger('Worker').log(`Processing queues; probes and metrics on :${port}`);
}

void bootstrapWorker();
