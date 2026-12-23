import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'crypto';
import { AddressInfo } from 'net';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configure-app';
import {
  MailerService,
  MailMessage,
} from '../../src/infra/mail/mailer.service';
import { RedisService } from '../../src/infra/redis/redis.service';
import { PrismaService } from '../../src/infra/prisma/prisma.service';

export const PASSWORD = 'Str0ng-Passw0rd!';

export type Method = 'get' | 'post' | 'patch' | 'delete';

export interface Player {
  token: string;
  refreshToken: string;
  email: string;
  userId: string;
  characterId: string;
  call: (method: Method, path: string, body?: object) => request.Test;
}

/** The real app, wired exactly like main.ts, with an in-memory mailbox. */
export class TestApp {
  readonly outbox: MailMessage[] = [];

  private constructor(readonly app: NestExpressApplication) {}

  static async start(options: { listen?: boolean } = {}): Promise<TestApp> {
    Logger.overrideLogger(false);
    const mailbox: MailMessage[] = [];
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailerService)
      .useValue({
        enabled: true,
        send: async (m: MailMessage) => void mailbox.push(m),
      })
      .compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>({
      rawBody: true,
      logger: false,
    });
    configureApp(app);
    // Limits live in Redis; don't inherit counters from the previous run.
    const redis = app.get(RedisService);
    if (redis.status === 'wait') await redis.connect();
    const counters = await redis.keys('throttle:*');
    if (counters.length) await redis.del(...counters);
    if (options.listen) await app.listen(0);
    else await app.init();
    const self = new TestApp(app);
    (self as { outbox: MailMessage[] }).outbox = mailbox;
    return self;
  }

  get prisma(): PrismaService {
    return this.app.get(PrismaService);
  }

  get port(): number {
    return (this.app.getHttpServer().address() as AddressInfo).port;
  }

  call(method: Method, path: string, body?: object, ip = randomIp()) {
    const req = request(this.app.getHttpServer())
      [method](path.startsWith('/health') ? path : `/api/v1${path}`)
      .set('X-Forwarded-For', ip);
    return body ? req.send(body) : req;
  }

  /** Register an account; with a character unless told otherwise. */
  async player(
    options: { name?: string; timezone?: string; character?: boolean } = {},
  ): Promise<Player> {
    const ip = randomIp();
    const email = `${randomUUID()}@test.lifequest.app`;
    const reg = await this.call(
      'post',
      '/auth/register',
      { email, password: PASSWORD },
      ip,
    ).expect(201);
    const { accessToken, refreshToken, user } = reg.body.data;
    const player: Player = {
      token: accessToken,
      refreshToken,
      email,
      userId: user.id,
      characterId: '',
      call: (method, path, body) =>
        this.call(method, path, body, ip).set(
          'Authorization',
          `Bearer ${accessToken}`,
        ),
    };
    if (options.character !== false) {
      const res = await player
        .call('post', '/characters', {
          name: options.name ?? 'Aria',
          characterClass: 'MAGE',
          timezone: options.timezone,
        })
        .expect(201);
      player.characterId = res.body.data.id;
    }
    return player;
  }

  /** Create a quest and return its id. */
  async quest(player: Player, body: object = {}): Promise<string> {
    const res = await player
      .call('post', '/quests', { title: 'Test quest', ...body })
      .expect(201);
    return res.body.data.id;
  }

  /** Create and complete a quest; returns the completion result. */
  async completeOne(player: Player, body: object = {}) {
    const id = await this.quest(player, body);
    const res = await player.call('post', `/quests/${id}/complete`).expect(201);
    return res.body.data;
  }

  async premium(player: Player, data: object = {}): Promise<void> {
    await this.prisma.subscription.create({
      data: {
        userId: player.userId,
        tier: 'PREMIUM',
        status: 'ACTIVE',
        currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
        ...data,
      },
    });
  }

  async guild(leader: Player, body: object = {}): Promise<string> {
    const tag = randomUUID().replace(/-/g, '').slice(0, 5).toUpperCase();
    const res = await leader
      .call('post', '/guilds', {
        name: `Guild ${randomUUID().slice(0, 18)}`,
        tag,
        ...body,
      })
      .expect(201);
    return res.body.data.id;
  }

  character(player: Player) {
    return this.prisma.character.findUniqueOrThrow({
      where: { id: player.characterId },
    });
  }

  close(): Promise<void> {
    return this.app.close();
  }
}

export function randomIp(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
}
