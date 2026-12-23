import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { RedisIoAdapter } from './modules/realtime/redis-io.adapter';

/**
 * Everything between a bare Nest app and the API clients talk to. Shared by
 * main.ts and the e2e tests, so tests run against the same behaviour. Create
 * the app with `rawBody: true`: billing webhooks are verified byte for byte.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);
  const corsOrigins = config.get<string[] | boolean>('app.corsOrigins', false);

  // Security & platform hardening
  app.set('trust proxy', config.get<number>('app.trustProxyHops', 0));
  app.disable('x-powered-by');
  app.use(helmet());
  app.enableCors({ origin: corsOrigins, credentials: true });
  app.useWebSocketAdapter(new RedisIoAdapter(app, corsOrigins));
  app.setGlobalPrefix(config.get<string>('app.apiPrefix', 'api/v1'), {
    exclude: ['health', 'health/ready', 'metrics'],
  });
  app.enableShutdownHooks();

  // Global validation, error handling and response envelope
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  if (config.get<boolean>('app.swaggerEnabled', false)) setupSwagger(app);
}

function setupSwagger(app: NestExpressApplication): void {
  const builder = new DocumentBuilder()
    .setTitle('Life Quest API')
    .setDescription('Turn your real life into an RPG — REST + WebSocket API')
    .setVersion('1.0')
    .addBearerAuth();
  for (const tag of [
    'auth',
    'character',
    'quests',
    'skills',
    'bosses',
    'achievements',
    'economy',
    'guilds',
    'pvp',
    'stats',
    'monetization',
  ]) {
    builder.addTag(tag);
  }
  const document = SwaggerModule.createDocument(app, builder.build());
  SwaggerModule.setup('docs', app, document);
}
