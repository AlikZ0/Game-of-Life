import { AchievementsService } from '../src/modules/achievements/application/achievements.service';
import { NotificationsService } from '../src/modules/notifications/application/notifications.service';
import { ReminderService } from '../src/modules/notifications/application/reminder.service';
import { BattlePassService } from '../src/modules/monetization/application/battle-pass.service';
import { ProgressionService } from '../src/modules/progression/application/progression.service';
import { RealtimeGateway } from '../src/modules/realtime/realtime.gateway';
import { PvpService } from '../src/modules/social/application/pvp.service';
import { StreaksService } from '../src/modules/streaks/application/streaks.service';
import { Player, TestApp } from './support/app';

const DAY = 86400000;
const statuses = (rs: { status: number }[]) => rs.map((r) => r.status).sort();

/** Game rules against a real database, including parallel requests. */
describe('Gameplay (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await TestApp.start();
  });
  afterAll(() => t.close());

  const ledgerSum = async (p: Player) =>
    (
      await t.prisma.goldLedgerEntry.aggregate({
        where: { characterId: p.characterId },
        _sum: { delta: true },
      })
    )._sum.delta ?? 0;

  describe('quests', () => {
    it('counts parallel completions of one quest once', async () => {
      const p = await t.player();
      const id = await t.quest(p);
      const res = await Promise.all(
        Array.from({ length: 6 }, () =>
          p.call('post', `/quests/${id}/complete`),
        ),
      );
      expect(statuses(res)).toEqual([201, 409, 409, 409, 409, 409]);
      const c = await t.character(p);
      expect(c).toMatchObject({ xp: 20, gold: 10 });
      expect(await ledgerSum(p)).toBe(c.gold);
    });

    it('keeps every reward of quests completed in parallel', async () => {
      const p = await t.player();
      const ids = await Promise.all(
        Array.from({ length: 5 }, () => t.quest(p, { difficulty: 'TRIVIAL' })),
      );
      const res = await Promise.all(
        ids.map((id) => p.call('post', `/quests/${id}/complete`)),
      );
      expect(statuses(res)).toEqual([201, 201, 201, 201, 201]);
      const c = await t.character(p);
      expect(c.gold).toBe(25);
      expect(await ledgerSum(p)).toBe(25);
      expect(res[0].body.data.streak).toBe(1);
    });

    it('derives rewards on the server and rejects them in the body', async () => {
      const p = await t.player();
      await p
        .call('post', '/quests', { title: 'Easy money', goldReward: 500 })
        .expect(400);
      const res = await p
        .call('post', '/quests', {
          title: 'Monthly review',
          cadence: 'MONTHLY',
          difficulty: 'EPIC',
        })
        .expect(201);
      expect(res.body.data).toMatchObject({ xpReward: 125, goldReward: 56 });
    });

    it('pays less as energy runs out, and still keeps the streak', async () => {
      const p = await t.player();
      await t.prisma.character.update({
        where: { id: p.characterId },
        data: { energy: 5, energyUpdatedAt: new Date() },
      });
      const half = await t.completeOne(p);
      expect(half).toMatchObject({ xpAwarded: 10, fatigued: true, streak: 1 });
      const none = await t.completeOne(p);
      expect(none).toMatchObject({ xpAwarded: 0, goldAwarded: 0 });
    });

    it('updates only the fields that were sent', async () => {
      const p = await t.player();
      const id = await t.quest(p, { difficulty: 'EPIC', cadence: 'WEEKLY' });
      const res = await p.call('patch', `/quests/${id}`, { title: 'Renamed' });
      expect(res.body.data).toMatchObject({
        title: 'Renamed',
        difficulty: 'EPIC',
        cadence: 'WEEKLY',
      });
    });

    it('follows the weekdays of a repeat rule', async () => {
      const p = await t.player();
      const today = new Date().getUTCDay() || 7;
      const id = await t.quest(p, {
        repeatRule: { daysOfWeek: [(today % 7) + 1] },
      });
      const [quest] = (await p.call('get', '/quests')).body.data;
      expect(quest.dueToday).toBe(false);
      await p.call('post', `/quests/${id}/complete`).expect(409);
      await p.call('patch', `/quests/${id}`, { repeatRule: null }).expect(200);
      await p.call('post', `/quests/${id}/complete`).expect(201);
    });

    it('closes a one-off quest for good', async () => {
      const p = await t.player();
      const id = await t.quest(p, { cadence: 'ONE_OFF' });
      await p.call('post', `/quests/${id}/complete`).expect(201);
      await p.call('post', `/quests/${id}/complete`).expect(409);
    });

    it('notifies about level-ups and queues guild/PvP/pass progress', async () => {
      const p = await t.player();
      const levelUp = jest.spyOn(t.app.get(RealtimeGateway), 'emitLevelUp');
      await t.prisma.character.update({
        where: { id: p.characterId },
        data: { xp: 95 },
      });
      const res = await t.completeOne(p);
      expect(res).toMatchObject({ newLevel: 2, levelsGained: 1 });
      expect(levelUp).toHaveBeenCalledWith(p.characterId, {
        newLevel: 2,
        levelsGained: 1,
      });
      const events = await t.prisma.outboxEvent.findMany({
        where: { payload: { path: ['characterId'], equals: p.characterId } },
      });
      expect(events).toHaveLength(1);
      expect(events[0].processedAt).not.toBeNull();
      levelUp.mockRestore();
    });

    it('retries progress that failed, and applies it exactly once', async () => {
      const p = await t.player();
      const pass = t.app.get(BattlePassService);
      const spy = jest
        .spyOn(pass, 'addXp')
        .mockRejectedValueOnce(new Error('database hiccup'));
      await t.completeOne(p); // the player still gets the reward
      spy.mockRestore();
      const where = { characterId: p.characterId };
      expect(await t.prisma.battlePassProgress.count({ where })).toBe(0);

      const event = await t.prisma.outboxEvent.findFirstOrThrow({
        where: { payload: { path: ['characterId'], equals: p.characterId } },
      });
      expect(event).toMatchObject({ attempts: 1, processedAt: null });
      const progression = t.app.get(ProgressionService);
      await Promise.all([
        progression.process(event.id),
        progression.process(event.id),
      ]);
      await progression.process(event.id);
      const progress = await t.prisma.battlePassProgress.findFirst({ where });
      expect(progress?.xp).toBe(20);
    });
  });

  describe('bosses', () => {
    it('pays the defeat reward once, whatever hits in parallel', async () => {
      const p = await t.player();
      const boss = await p
        .call('post', '/bosses', { name: 'Exam', maxHp: 10 })
        .expect(201);
      expect(boss.body.data).toMatchObject({ rewardXp: 10, rewardGold: 5 });
      const bossId = boss.body.data.id;
      const ids = await Promise.all(
        [1, 2, 3].map(() => t.quest(p, { bossId })),
      );
      const res = await Promise.all(
        ids.map((id) => p.call('post', `/quests/${id}/complete`)),
      );
      expect(res.filter((r) => r.body.data.bossDefeated)).toHaveLength(1);
      expect((await t.character(p)).gold).toBe(35);
      expect(
        await t.prisma.goldLedgerEntry.count({ where: { refId: bossId } }),
      ).toBe(1);
    });

    it('rejects custom rewards and out-of-range HP', async () => {
      const p = await t.player();
      const post = (body: object) => p.call('post', '/bosses', body);
      await post({ name: 'Boss', maxHp: 100, rewardGold: 9999 }).expect(400);
      await post({ name: 'Boss', maxHp: 1 }).expect(400);
      await post({ name: 'Boss', maxHp: 100, deadline: 'soon' }).expect(400);
    });

    it('can be abandoned, after which quests leave it alone', async () => {
      const p = await t.player();
      const boss = await p.call('post', '/bosses', { name: 'Old', maxHp: 50 });
      const bossId = boss.body.data.id;
      const id = await t.quest(p, { bossId });
      await p.call('post', `/bosses/${bossId}/abandon`).expect(201);
      await p.call('post', `/bosses/${bossId}/abandon`).expect(409);
      const res = await p.call('post', `/quests/${id}/complete`).expect(201);
      expect(res.body.data.bossDamage).toBeUndefined();
      await p.call('post', '/quests', { title: 'Late', bossId }).expect(400);
    });
  });

  describe('streaks', () => {
    const at = (day: number) => new Date(Date.UTC(2026, 5, day, 12));
    const register = (p: Player, day: number) =>
      t.app
        .get(StreaksService)
        .registerActivity(p.characterId, 'UTC', undefined, at(day));

    it('grows once a day and restarts after a gap', async () => {
      const p = await t.player();
      expect((await register(p, 1)).current).toBe(1);
      expect((await register(p, 1)).current).toBe(1);
      expect((await register(p, 2)).current).toBe(2);
      expect(await register(p, 3)).toMatchObject({
        current: 3,
        milestoneReached: 3,
        bonusGold: 25,
      });
      expect(await register(p, 6)).toMatchObject({ current: 1, longest: 3 });
    });

    it('spends one freeze per missed day', async () => {
      const p = await t.player();
      await register(p, 1);
      await t.prisma.streak.update({
        where: { characterId: p.characterId },
        data: { freezeCount: 2 },
      });
      const state = await register(p, 4);
      expect(state).toMatchObject({ current: 2, freezeCount: 0 });
    });

    it('sells freezes for gold, up to the cap', async () => {
      const p = await t.player();
      await p.call('post', '/streaks/freezes').expect(400); // no gold yet
      await t.prisma.character.update({
        where: { id: p.characterId },
        data: { gold: 1000 },
      });
      const res = await Promise.all(
        Array.from({ length: 5 }, () => p.call('post', '/streaks/freezes')),
      );
      expect(statuses(res)).toEqual([201, 201, 201, 409, 409]);
      expect((await t.character(p)).gold).toBe(1000 - 3 * 40);
    });
  });

  describe('shop and inventory', () => {
    const setGold = (p: Player, gold: number) =>
      t.prisma.character.update({
        where: { id: p.characterId },
        data: { gold },
      });

    it('never oversells stock or overspends gold', async () => {
      const p = await t.player();
      await setGold(p, 100);
      const make = async (body: object) =>
        (await p.call('post', '/shop', body).expect(201)).body.data
          .id as string;
      const single = await make({ title: 'Movie', goldCost: 10, stock: 1 });
      const buy = (id: string) => () => p.call('post', `/shop/${id}/redeem`);
      const res = await Promise.all([1, 2, 3].map(buy(single)));
      expect(statuses(res)).toEqual([201, 400, 400]);

      const pricey = await make({ title: 'Dinner', goldCost: 50 });
      const res2 = await Promise.all([1, 2, 3].map(buy(pricey)));
      expect(statuses(res2)).toEqual([201, 400, 400]);
      expect((await t.character(p)).gold).toBe(40);
    });

    it('wears one item per type and uses up consumables', async () => {
      const p = await t.player();
      const add = (
        itemType: 'TITLE' | 'CONSUMABLE_ENERGY_POTION',
        name: string,
      ) =>
        t.prisma.inventoryItem.create({
          data: { characterId: p.characterId, itemType, refKey: name, name },
        });
      const [a, b, potion] = [
        await add('TITLE', 'Unbroken'),
        await add('TITLE', 'Pathfinder'),
        await add('CONSUMABLE_ENERGY_POTION', 'Potion'),
      ];
      const equip = (id: string) =>
        p.call('post', `/inventory/${id}/equip`, { equipped: true });
      await equip(a.id).expect(201);
      await equip(b.id).expect(201);
      const worn = await t.prisma.inventoryItem.findMany({
        where: { characterId: p.characterId, equipped: true },
      });
      expect(worn.map((i) => i.name)).toEqual(['Pathfinder']);
      expect((await t.character(p)).activeTitle).toBe('Pathfinder');
      await equip(potion.id).expect(400);

      await t.prisma.character.update({
        where: { id: p.characterId },
        data: { energy: 10, energyUpdatedAt: new Date() },
      });
      const use = () => p.call('post', `/inventory/${potion.id}/use`);
      expect(statuses(await Promise.all([use(), use()]))).toEqual([201, 404]);
      expect((await t.character(p)).energy).toBe(60);
      await p
        .call('patch', '/characters/me', { activeTitle: 'Emperor' })
        .expect(400);
    });
  });

  describe('achievements', () => {
    it('unlocks and pays once under parallel evaluation', async () => {
      const p = await t.player();
      // Straight to the table: a running worker must not get there first.
      await t.prisma.boss.create({
        data: {
          characterId: p.characterId,
          name: 'Imp',
          maxHp: 10,
          currentHp: 0,
          status: 'DEFEATED',
          defeatedAt: new Date(),
        },
      });
      const before = (await t.character(p)).gold;
      const svc = t.app.get(AchievementsService);
      const runs = await Promise.all(
        [1, 2, 3].map(() => svc.evaluate(p.characterId)),
      );
      const unlocked = runs.flat();
      expect(unlocked.length).toBeGreaterThan(0);
      expect(new Set(unlocked.map((a) => a.id)).size).toBe(unlocked.length);
      const gained = unlocked.reduce((sum, a) => sum + a.rewardGold, 0);
      expect((await t.character(p)).gold).toBe(before + gained);

      const list = (await p.call('get', '/achievements').expect(200)).body.data;
      expect(JSON.stringify(list)).toContain(unlocked[0].id);
    });
  });

  describe('battle pass', () => {
    const reach = async (p: Player, xp: number) =>
      t.prisma.$transaction((tx) =>
        t.app.get(BattlePassService).addXp(tx, p.characterId, xp),
      );
    const claim = (p: Player, tier: number) =>
      p.call('post', `/battle-pass/claim/${tier}`);

    it('advances tiers and pays a tier once', async () => {
      const p = await t.player();
      await claim(p, 1).expect(400);
      await reach(p, 300);
      const pass = (await p.call('get', '/battle-pass/current').expect(200))
        .body.data;
      expect(pass.progress).toMatchObject({ xp: 300, tier: 2 });
      expect(pass.tiers).toHaveLength(30);
      const res = await Promise.all([claim(p, 1), claim(p, 1), claim(p, 1)]);
      expect(statuses(res)).toEqual([201, 400, 400]);
      expect((await t.character(p)).totalXp).toBe(10n);
      await claim(p, 30).expect(400);
    });

    it('adds the premium reward for subscribers, also afterwards', async () => {
      const p = await t.player();
      await reach(p, 100);
      const free = (await claim(p, 1).expect(201)).body.data;
      expect(free).toMatchObject({
        claimedTiers: [1],
        claimedPremiumTiers: [],
      });
      await t.premium(p);
      const paid = (await claim(p, 1).expect(201)).body.data;
      expect(paid.rewards).toHaveLength(1);
      expect(paid.claimedPremiumTiers).toEqual([1]);
      const items = (await p.call('get', '/inventory')).body.data;
      expect(items[0].itemType).toBe('CONSUMABLE_ENERGY_POTION');
    });
  });

  describe('duels', () => {
    const challenge = (a: Player, b: Player, metric = 'XP') =>
      a.call('post', '/pvp', { opponentId: b.characterId, metric });
    const expire = (id: string) =>
      t.prisma.pvpChallenge.update({
        where: { id },
        data: { endAt: new Date(Date.now() - 1000) },
      });

    it('allows one open duel per pair and only scored metrics', async () => {
      const [a, b] = [await t.player(), await t.player()];
      const res = await Promise.all([
        challenge(a, b),
        challenge(b, a),
        challenge(a, b),
      ]);
      expect(statuses(res)).toEqual([201, 409, 409]);
      await challenge(a, a).expect(400);
      await challenge(a, b, 'STEPS').expect(400);
    });

    it('scores both sides, pays the winner once, and ends', async () => {
      const [a, b] = [
        await t.player({ name: 'Ann' }),
        await t.player({ name: 'Bob' }),
      ];
      const id = (await challenge(a, b).expect(201)).body.data.id;
      await a.call('post', `/pvp/${id}/accept`).expect(403);
      await b.call('post', `/pvp/${id}/accept`).expect(201);
      await b.call('post', `/pvp/${id}/accept`).expect(400);
      await t.completeOne(a, { difficulty: 'HARD' });
      await t.completeOne(b);
      const view = (await b.call('get', `/pvp/${id}/standings`)).body.data;
      expect(view).toMatchObject({
        challengerScore: 32,
        opponentScore: 20,
        isChallenger: false,
        opponentName: 'Ann',
      });

      const pvp = t.app.get(PvpService);
      await pvp.finalize(id); // still running: nothing happens
      await expire(id);
      const before = (await t.character(a)).gold;
      await Promise.all([pvp.finalize(id), pvp.finalize(id)]);
      expect((await t.character(a)).gold).toBe(before + 100);
      const done = await t.prisma.pvpChallenge.findUnique({ where: { id } });
      expect(done).toMatchObject({
        status: 'FINISHED',
        winnerId: a.characterId,
      });
    });

    it('ends a draw without a winner', async () => {
      const [a, b] = [await t.player(), await t.player()];
      const id = (await challenge(a, b)).body.data.id;
      await b.call('post', `/pvp/${id}/accept`).expect(201);
      await expire(id);
      await t.app.get(PvpService).finalize(id);
      const duel = await t.prisma.pvpChallenge.findUnique({ where: { id } });
      expect(duel).toMatchObject({ status: 'FINISHED', winnerId: null });
      expect((await t.character(a)).gold).toBe(0);
    });

    it('can be declined, and is private to its players', async () => {
      const [a, b, c] = [await t.player(), await t.player(), await t.player()];
      const id = (await challenge(a, b)).body.data.id;
      await c.call('get', `/pvp/${id}/standings`).expect(404);
      await c.call('post', `/pvp/${id}/decline`).expect(404);
      const res = await b.call('post', `/pvp/${id}/decline`).expect(201);
      expect(res.body.data.status).toBe('CANCELLED');
      await challenge(a, b).expect(201);
    });
  });

  describe('time zones', () => {
    it('keeps the day in the player’s zone and limits switching', async () => {
      const p = await t.player({ timezone: 'Pacific/Kiritimati' });
      const res = await t.completeOne(p);
      expect(res.streak).toBe(1);
      const streak = await t.prisma.streak.findUniqueOrThrow({
        where: { characterId: p.characterId },
      });
      const day = new Date(Date.now() + 14 * 3600000)
        .toISOString()
        .slice(0, 10);
      expect(streak.lastActiveDay).toBe(day);
      const series = (await p.call('get', '/stats/xp-series?days=7')).body.data;
      if (Array.isArray(series))
        expect(series).toEqual([{ date: day, xp: 20 }]);

      const move = (timezone: string) =>
        p.call('patch', '/characters/me', { timezone });
      await move('Mars/Olympus').expect(400);
      await move('Europe/Kyiv').expect(200);
      await move('Asia/Tokyo').expect(409);
    });

    it('reminds at 18:00 local time, once a day', async () => {
      const notifications = t.app.get(NotificationsService);
      const sent: string[] = [];
      const spy = jest
        .spyOn(notifications, 'send')
        .mockImplementation(async (userId) => void sent.push(userId));
      const [due, done] = [await t.player(), await t.player()];
      for (const p of [due, done]) {
        await p
          .call('post', '/notifications/token', {
            fcmToken: `device-token-${p.userId}`,
            platform: 'android',
          })
          .expect(201);
        await t.quest(p);
      }
      const tomorrow = new Date(Date.now() + DAY).toISOString().slice(0, 10);
      const quest = await t.prisma.quest.findFirstOrThrow({
        where: { characterId: done.characterId },
      });
      await t.prisma.questCompletion.create({
        data: {
          questId: quest.id,
          characterId: done.characterId,
          periodKey: tomorrow,
          xpAwarded: 0,
          goldAwarded: 0,
        },
      });
      const reminders = t.app.get(ReminderService);
      await reminders.sendDailyReminders(new Date(`${tomorrow}T17:45:00Z`));
      expect(sent).not.toContain(due.userId);
      const six = new Date(`${tomorrow}T18:00:00Z`);
      await Promise.all([
        reminders.sendDailyReminders(six),
        reminders.sendDailyReminders(six),
      ]);
      expect(sent.filter((id) => id === due.userId)).toHaveLength(1);
      expect(sent).not.toContain(done.userId);
      spy.mockRestore();
    });
  });
});
