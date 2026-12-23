import { AuthProvider } from '@prisma/client';
import { OAuthVerifier } from '../src/modules/auth/infrastructure/oauth-verifier';
import { PASSWORD, randomIp, TestApp } from './support/app';

describe('Accounts (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await TestApp.start();
  });
  afterAll(() => t.close());

  const refresh = (refreshToken: string) =>
    t.call('post', '/auth/refresh', { refreshToken });
  const login = (email: string, password: string) =>
    t.call('post', '/auth/login', { email, password });

  describe('sign-in', () => {
    it('treats an email the same in any letter case', async () => {
      const p = await t.player({ character: false });
      const upper = p.email.toUpperCase();
      await login(upper, PASSWORD).expect(201);
      await t
        .call('post', '/auth/register', { email: upper, password: PASSWORD })
        .expect(409);
    });

    it('tells who signed in and whether there is a character', async () => {
      const p = await t.player();
      const res = await login(p.email, PASSWORD).expect(201);
      expect(res.body.data).toMatchObject({
        hasCharacter: true,
        user: { id: p.userId, email: p.email },
      });
      const me = await p.call('get', '/auth/me').expect(200);
      expect(me.body.data).toEqual({
        id: p.userId,
        userId: p.userId,
        email: p.email,
        characterId: p.characterId,
        hasCharacter: true,
      });
    });

    it('locks out deactivated accounts', async () => {
      const p = await t.player();
      await t.prisma.user.update({
        where: { id: p.userId },
        data: { isActive: false },
      });
      await login(p.email, PASSWORD).expect(401);
      await refresh(p.refreshToken).expect(401);
      await p.call('get', '/quests').expect(401);
    });

    it('asks for a character where one is needed', async () => {
      const p = await t.player({ character: false });
      await p.call('get', '/quests').expect(404);
    });
  });

  describe('sessions', () => {
    it('lets one of several parallel refreshes through', async () => {
      const p = await t.player({ character: false });
      const res = await Promise.all(
        Array.from({ length: 5 }, () => refresh(p.refreshToken)),
      );
      expect(res.filter((r) => r.status === 201)).toHaveLength(1);
      expect(res.filter((r) => r.status === 401)).toHaveLength(4);
    });

    it('ends the session when a spent token comes back later', async () => {
      const p = await t.player({ character: false });
      const next = (await refresh(p.refreshToken).expect(201)).body.data
        .refreshToken;
      await t.prisma.refreshToken.updateMany({
        where: { userId: p.userId, rotatedAt: { not: null } },
        data: { rotatedAt: new Date(Date.now() - 60_000) },
      });
      await refresh(p.refreshToken).expect(401);
      await refresh(next).expect(401);
      await login(p.email, PASSWORD).expect(201);
    });

    it('logs out without a live access token', async () => {
      const p = await t.player({ character: false });
      const { refreshToken } = p;
      await t.call('post', '/auth/logout', { refreshToken }).expect(201);
      await refresh(refreshToken).expect(401);
    });
  });

  describe('forgotten password', () => {
    const forgot = (email: string) =>
      t.call('post', '/auth/password/forgot', { email }).expect(202);
    const reset = (email: string, code: string, password = 'N3w-Passw0rd!') =>
      t.call('post', '/auth/password/reset', { email, code, password });

    async function codeFor(email: string): Promise<string> {
      await forgot(email);
      for (let i = 0; i < 100; i++) {
        const mail = t.outbox.find((m) => m.to === email);
        if (mail) return mail.subject.slice(0, 6);
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error('no mail arrived');
    }

    it('sets a new password and signs out every device', async () => {
      const p = await t.player({ character: false });
      const code = await codeFor(p.email);
      const res = await Promise.all([
        reset(p.email, code),
        reset(p.email, code),
      ]);
      expect(res.map((r) => r.status).sort()).toEqual([200, 400]);
      await refresh(p.refreshToken).expect(401);
      await login(p.email, PASSWORD).expect(401);
      await login(p.email, 'N3w-Passw0rd!').expect(201);
      await reset(p.email, code).expect(400);
    });

    it('drops the code after five wrong attempts', async () => {
      const p = await t.player({ character: false });
      const code = await codeFor(p.email);
      const wrong = code === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++) await reset(p.email, wrong).expect(400);
      await reset(p.email, code).expect(400);
      await login(p.email, PASSWORD).expect(201);
    });

    it('answers alike for unknown addresses, and sends nothing', async () => {
      const before = t.outbox.length;
      await forgot('nobody@test.lifequest.app');
      await new Promise((r) => setTimeout(r, 100));
      expect(t.outbox).toHaveLength(before);
    });
  });

  describe('Google and Apple', () => {
    let subject = 0;
    const signIn = (email: string, emailVerified: boolean, id?: string) => {
      const providerId = id ?? `g-${Date.now()}-${subject++}`;
      jest
        .spyOn(t.app.get(OAuthVerifier), 'verifyGoogle')
        .mockResolvedValueOnce({ providerId, email, emailVerified });
      return t.call('post', '/auth/google', { idToken: 'token' });
    };

    it('creates an account once and finds it again', async () => {
      const id = `g-again-${Date.now()}`;
      const email = `${id}@test.lifequest.app`;
      const first = (await signIn(email, true, id).expect(201)).body.data;
      const second = (await signIn('', false, id).expect(201)).body.data;
      expect(second.user.id).toBe(first.user.id);
    });

    it('links by verified email and drops an unconfirmed password', async () => {
      const p = await t.player();
      const res = (await signIn(p.email, true).expect(201)).body.data;
      expect(res).toMatchObject({ hasCharacter: true, user: { id: p.userId } });
      await login(p.email, PASSWORD).expect(401);
      await refresh(p.refreshToken).expect(401);
      const linked = await t.prisma.userIdentity.findMany({
        where: { userId: p.userId },
      });
      expect(linked.map((i) => i.provider)).toEqual([AuthProvider.GOOGLE]);
    });

    it('keeps the password of an account with a confirmed email', async () => {
      const p = await t.player();
      await t.prisma.user.update({
        where: { id: p.userId },
        data: { emailVerified: true },
      });
      await signIn(p.email, true).expect(201);
      await login(p.email, PASSWORD).expect(201);
    });

    it('does not link an email the provider has not verified', async () => {
      const p = await t.player();
      await signIn(p.email, false).expect(409);
    });
  });

  describe('account deletion', () => {
    it('needs the password and removes everything', async () => {
      const [p, mate] = [await t.player(), await t.player()];
      const guildId = await t.guild(p);
      await mate.call('post', `/guilds/${guildId}/join`).expect(201);
      await p
        .call('post', `/guilds/${guildId}/messages`, { body: 'Hi' })
        .expect(201);
      await t.completeOne(p);

      await p.call('delete', '/auth/me').expect(403);
      await p.call('delete', '/auth/me', { password: 'wrong' }).expect(403);
      await p.call('delete', '/auth/me', { password: PASSWORD }).expect(204);

      await p.call('get', '/auth/me').expect(401);
      await login(p.email, PASSWORD).expect(401);
      const { characterId } = p;
      expect(
        await Promise.all([
          t.prisma.user.count({ where: { id: p.userId } }),
          t.prisma.character.count({ where: { id: characterId } }),
          t.prisma.quest.count({ where: { characterId } }),
          t.prisma.guildMessage.count({ where: { characterId } }),
        ]),
      ).toEqual([0, 0, 0, 0]);
      const guild = (await mate.call('get', '/guilds/me')).body.data;
      expect(guild).toMatchObject({ id: guildId, myRole: 'LEADER' });
    });
  });

  it('limits attempts per client address', async () => {
    const ip = randomIp();
    const attempt = () =>
      t.call('post', '/auth/login', { email: 'a@b.co', password: 'x' }, ip);
    const codes: number[] = [];
    for (let i = 0; i < 10; i++) codes.push((await attempt()).status);
    expect(codes.slice(0, 8)).toEqual(Array(8).fill(401));
    expect(codes.slice(8)).toEqual([429, 429]);
    await login('a@b.co', 'x').expect(401); // someone else isn't affected
  });

  it('rejects malformed and unexpected input', async () => {
    const body = { email: 'x@test.lifequest.app', password: PASSWORD };
    await t
      .call('post', '/auth/register', { ...body, isActive: true })
      .expect(400);
    const res = await t
      .call('post', '/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(res.status).toBe(400);
  });
});
