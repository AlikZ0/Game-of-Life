import { io, Socket } from 'socket.io-client';
import { GuildsService } from '../src/modules/social/application/guilds.service';
import { RedisService } from '../src/infra/redis/redis.service';
import { ACHIEVEMENT_UNLOCKED_CHANNEL } from '../src/modules/gamification/gamification.constants';
import { Player, TestApp } from './support/app';

describe('Guilds and live updates (e2e)', () => {
  let t: TestApp;
  /** A second API replica on the same database and Redis. */
  let other: TestApp;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    t = await TestApp.start({ listen: true });
    other = await TestApp.start({ listen: true });
  });
  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await t.close();
    await other.close();
  });

  const join = (p: Player, id: string, body?: object) =>
    p.call('post', `/guilds/${id}/join`, body);

  describe('membership', () => {
    it('shows chat, missions and ranking to members only', async () => {
      const [leader, outsider] = [await t.player(), await t.player()];
      const id = await t.guild(leader);
      for (const path of ['messages', 'missions', 'leaderboard']) {
        await outsider.call('get', `/guilds/${id}/${path}`).expect(403);
        await leader.call('get', `/guilds/${id}/${path}`).expect(200);
      }
      const card = (await outsider.call('get', `/guilds/${id}`)).body.data;
      expect(card).toMatchObject({ id, memberCount: 1 });
      expect(card).not.toHaveProperty('members');
      expect(card).not.toHaveProperty('inviteCode');
    });

    it('opens private guilds by invite code only', async () => {
      const [leader, a, b] = [
        await t.player(),
        await t.player(),
        await t.player(),
      ];
      const id = await t.guild(leader, { isPublic: false });
      await a.call('get', `/guilds/${id}`).expect(404);
      await join(a, id).expect(403);
      const list = (await a.call('get', '/guilds?limit=100')).body.data.items;
      expect(list.map((g: { id: string }) => g.id)).not.toContain(id);
      const { inviteCode } = (await leader.call('get', '/guilds/me')).body.data;
      await join(a, id, { inviteCode }).expect(201);
      await b
        .call('post', '/guilds/join', { inviteCode: inviteCode.toLowerCase() })
        .expect(201);
    });

    it('finds public guilds by name', async () => {
      const [leader, p] = [await t.player(), await t.player()];
      const name = `Quokka Riders ${Date.now()}`;
      const id = await t.guild(leader, { name });
      const res = await p.call('get', `/guilds?search=${name.toLowerCase()}`);
      expect(res.body.data.items).toEqual([
        expect.objectContaining({ id, memberCount: 1 }),
      ]);
    });

    it('takes a player into one guild, however many they join at once', async () => {
      const [l1, l2, p] = [
        await t.player(),
        await t.player(),
        await t.player(),
      ];
      const ids = [await t.guild(l1), await t.guild(l2)];
      const res = await Promise.all(ids.map((id) => join(p, id)));
      expect(res.map((r) => r.status).sort()).toEqual([201, 400]);
    });

    it('hands over leadership and dissolves an empty guild', async () => {
      const [leader, member] = [await t.player(), await t.player()];
      const id = await t.guild(leader);
      await join(member, id).expect(201);
      await leader.call('post', `/guilds/${id}/leave`).expect(201);
      const mine = (await member.call('get', '/guilds/me')).body.data;
      expect(mine).toMatchObject({ myRole: 'LEADER' });
      await member.call('post', `/guilds/${id}/leave`).expect(201);
      expect(await t.prisma.guild.count({ where: { id } })).toBe(0);
      expect((await member.call('get', '/guilds/me')).body.data).toBeNull();
    });
  });

  describe('missions', () => {
    it('pay every member once, in proportion to the target', async () => {
      const [leader, member] = [await t.player(), await t.player()];
      const id = await t.guild(leader);
      await join(member, id).expect(201);
      const create = (body: object) =>
        leader.call('post', `/guilds/${id}/missions`, body);
      await create({ title: 'Rich', targetValue: 10, rewardGold: 9999 }).expect(
        400,
      );
      const mission = await create({ title: 'Warm-up', targetValue: 40 });
      expect(mission.body.data.rewardGold).toBe(10);

      const done = await Promise.all([
        t.completeOne(leader),
        t.completeOne(member),
        t.completeOne(member),
      ]);
      expect(done).toHaveLength(3);
      const paid = await t.prisma.goldLedgerEntry.findMany({
        where: { refId: mission.body.data.id },
      });
      expect(paid.map((e) => e.delta)).toEqual([10, 10]);
      const [m] = (await member.call('get', `/guilds/${id}/missions`)).body
        .data;
      expect(m.completedAt).not.toBeNull();
      const board = (await member.call('get', `/guilds/${id}/leaderboard`)).body
        .data;
      expect(board.map((r: { weeklyXp: number }) => r.weeklyXp)).toEqual([
        40, 20,
      ]);
    });

    it('are limited to three at a time and 30 days', async () => {
      const leader = await t.player();
      const id = await t.guild(leader);
      const create = (body: object = {}) =>
        leader.call('post', `/guilds/${id}/missions`, {
          title: 'Mission',
          targetValue: 100,
          ...body,
        });
      await create({ expiresAt: '2020-01-01' }).expect(400);
      await create({ expiresAt: '2100-01-01' }).expect(400);
      await create({ metric: 'STEPS' }).expect(400);
      const res = await Promise.all([1, 2, 3, 4, 5].map(() => create()));
      expect(res.map((r) => r.status).sort()).toEqual([
        201, 201, 201, 409, 409,
      ]);
    });
  });

  it('starts the weekly ranking over, once a week', async () => {
    const leader = await t.player();
    await t.guild(leader);
    await t.completeOne(leader);
    const redis = t.app.get(RedisService);
    const forget = async () => {
      const keys = await redis.keys('lock:guilds:weekly-reset:*');
      if (keys.length) await redis.del(...keys);
    };
    await forget();
    const weekly = async () =>
      (
        await t.prisma.guildMember.findUniqueOrThrow({
          where: { characterId: leader.characterId },
        })
      ).weeklyXp;
    expect(await weekly()).toBe(20);
    await t.app.get(GuildsService).resetWeeklyXp();
    expect(await weekly()).toBe(0);
    await t.completeOne(leader);
    await other.app.get(GuildsService).resetWeeklyXp(); // already done
    expect(await weekly()).toBe(20);
    await forget();
  });

  describe('sockets', () => {
    const open = (on: TestApp, token?: string) => {
      const socket = io(`http://127.0.0.1:${on.port}/realtime`, {
        auth: token ? { token } : {},
        transports: ['websocket'],
        reconnection: false,
      });
      sockets.push(socket);
      return socket;
    };
    const ready = async (socket: Socket) => {
      // The server answers once it has joined the rooms.
      await new Promise((r) => socket.once('connect', () => r(null)));
      await new Promise((r) => setTimeout(r, 200));
    };
    const collect = <T>(socket: Socket, name: string): T[] => {
      const got: T[] = [];
      socket.on(name, (e: T) => got.push(e));
      return got;
    };
    const settle = () => new Promise((r) => setTimeout(r, 300));

    it('turn away clients without a valid token', async () => {
      for (const token of [undefined, 'nonsense']) {
        const reason = await new Promise((r) =>
          open(t, token).once('disconnect', r),
        );
        expect(reason).toBe('io server disconnect');
      }
    });

    it('deliver guild chat across replicas, to members only', async () => {
      const [leader, member, outsider] = [
        await t.player({ name: 'Ann' }),
        await t.player(),
        await t.player(),
      ];
      const id = await t.guild(leader);
      const [s1, s2] = [open(other, member.token), open(other, outsider.token)];
      await Promise.all([ready(s1), ready(s2)]);
      const [seen, leaked] = [
        collect<{ body: string; authorName: string }>(s1, 'guild:message'),
        collect(s2, 'guild:message'),
      ];
      // Joining takes effect on a socket that is already open.
      await join(member, id).expect(201);
      await settle();
      const say = (body: string) =>
        leader.call('post', `/guilds/${id}/messages`, { body }).expect(201);
      await say('Hello');
      await settle();
      expect(seen).toEqual([
        expect.objectContaining({ body: 'Hello', authorName: 'Ann' }),
      ]);
      expect(leaked).toEqual([]);

      await member.call('post', `/guilds/${id}/leave`).expect(201);
      await settle();
      await say('Secret plans');
      await settle();
      expect(seen).toHaveLength(1);
    });

    it('announce an achievement once per device', async () => {
      const p = await t.player();
      const [s1, s2] = [open(t, p.token), open(other, p.token)];
      await Promise.all([ready(s1), ready(s2)]);
      const got = [s1, s2].map((s) => collect(s, 'achievement-unlocked'));
      await t.app.get(RedisService).publish(
        ACHIEVEMENT_UNLOCKED_CHANNEL,
        JSON.stringify({
          characterId: p.characterId,
          achievements: [{ id: 'x', name: 'X', rarity: 'GOLD', icon: 'x' }],
        }),
      );
      await settle();
      expect(got.map((g) => g.length)).toEqual([1, 1]);
    });
  });
});
