import {
  Character,
  CharacterClass,
  Difficulty,
  ItemType,
  LedgerReason,
  Prisma,
  PrismaClient,
  QuestCadence,
} from '@prisma/client';
import { dayKey, isValidTimezone, periodKeyFor } from '../common/utils/period';
import { PrismaService } from '../infra/prisma/prisma.service';
import { AchievementsService } from '../modules/achievements/application/achievements.service';
import { syncAchievementCatalog } from '../modules/achievements/infrastructure/sync-catalog';
import { PasswordHasher } from '../modules/auth/infrastructure/password.hasher';
import { CharacterService } from '../modules/character/application/character.service';
import { PrismaCharacterRepository } from '../modules/character/infrastructure/prisma-character.repository';
import {
  maxEnergyForLevel,
  maxHpForLevel,
} from '../modules/gamification/domain/energy';
import { applyXp, xpForLevel } from '../modules/gamification/domain/leveling';
import {
  bossReward,
  computeReward,
  streakMultiplier,
} from '../modules/gamification/domain/rewards';
import { ensureActiveSeason } from '../modules/monetization/infrastructure/ensure-season';
import { DEFAULT_SKILLS } from '../modules/skills/domain/skill-catalog';
import { missionGold } from '../modules/social/domain/metrics';
import { STREAK_MILESTONES } from '../modules/streaks/application/streaks.service';

/**
 * Fills a database with a lively demo world: a hero with a month of history, a
 * guild, duels, a boss one hit from defeat. See docs/DEMO.md.
 *
 * It only ever touches accounts at @demo.lifequest.app, and replaces them on
 * every run. Refuses to run unless DEMO_MODE=true: the demo password is public.
 */
const DOMAIN = '@demo.lifequest.app';
const DAY = 86400000;
const STREAK = 29;
const HISTORY_DAYS = 45;

const lang = process.env.DEMO_LANG === 'en' ? 'en' : 'ru';
const L = (ru: string, en: string) => (lang === 'en' ? en : ru);
const timezone = isValidTimezone(process.env.DEMO_TIMEZONE ?? '')
  ? process.env.DEMO_TIMEZONE!
  : 'UTC';
const password = process.env.DEMO_PASSWORD || 'demo-quest';

/** Repeatable pseudo-random numbers: the demo looks the same every time. */
let state = 20261;
const random = () => {
  state = (state * 48271) % 2147483647;
  return state / 2147483647;
};

const now = new Date();
const daysAgo = (days: number, hour = 12) => {
  const d = new Date(now.getTime() - days * DAY);
  d.setUTCHours(hour, Math.floor(random() * 60), 0, 0);
  return d > now ? new Date(now.getTime() - 60_000) : d;
};

const HABITS = [
  {
    title: L('Кодить 45 минут', 'Code for 45 minutes'),
    difficulty: Difficulty.HARD,
    skillKey: 'programming',
    chance: 0.95,
  },
  {
    title: L('Тренировка', 'Workout'),
    difficulty: Difficulty.MEDIUM,
    skillKey: 'fitness',
    chance: 0.7,
  },
  {
    title: L('Прочитать 20 страниц', 'Read 20 pages'),
    difficulty: Difficulty.EASY,
    skillKey: 'reading',
    chance: 0.8,
  },
  {
    title: L('Английский: 15 новых слов', 'English: 15 new words'),
    difficulty: Difficulty.EASY,
    skillKey: 'english',
    chance: 0.6,
  },
  {
    title: L('Лечь спать до 23:30', 'In bed by 23:30'),
    difficulty: Difficulty.TRIVIAL,
    skillKey: 'discipline',
    chance: 0.65,
  },
];

const FRIENDS: [string, string, CharacterClass, number][] = [
  ['mira', L('Мира', 'Mira'), CharacterClass.WARRIOR, 11],
  ['leo', L('Лео', 'Leo'), CharacterClass.ROGUE, 8],
  ['nika', L('Ника', 'Nika'), CharacterClass.PALADIN, 9],
  ['tim', L('Тим', 'Tim'), CharacterClass.RANGER, 5],
];

async function createPlayer(
  db: PrismaClient,
  login: string,
  name: string,
  characterClass: CharacterClass,
  passwordHash: string | null,
  level = 1,
): Promise<Character> {
  let totalXp = 0;
  for (let l = 1; l < level; l++) totalXp += xpForLevel(l);
  const user = await db.user.create({
    data: {
      email: `${login}${DOMAIN}`,
      passwordHash,
      emailVerified: true,
      createdAt: daysAgo(HISTORY_DAYS + 1),
      character: {
        create: {
          name,
          characterClass,
          timezone,
          level,
          totalXp,
          hp: maxHpForLevel(level),
          maxHp: maxHpForLevel(level),
          energy: maxEnergyForLevel(level),
          maxEnergy: maxEnergyForLevel(level),
          createdAt: daysAgo(HISTORY_DAYS + 1),
          skills: { create: DEFAULT_SKILLS.map((s) => ({ ...s })) },
          streak: { create: {} },
        },
      },
    },
    include: { character: true },
  });
  return user.character!;
}

/** Plays `HISTORY_DAYS` days of the hero's habits with the real game rules. */
async function playHistory(db: PrismaClient, hero: Character) {
  const quests = await Promise.all(
    HABITS.map(({ chance: _chance, ...data }) =>
      db.quest.create({
        data: {
          ...data,
          characterId: hero.id,
          cadence: QuestCadence.DAILY,
          createdAt: daysAgo(HISTORY_DAYS + 1),
        },
      }),
    ),
  );
  const skills = new Map(
    (await db.skill.findMany({ where: { characterId: hero.id } })).map((s) => [
      s.key,
      { ...s, total: 0 },
    ]),
  );
  const completions: Prisma.QuestCompletionCreateManyInput[] = [];
  const ledger: Prisma.GoldLedgerEntryCreateManyInput[] = [];
  const skillEvents: Prisma.SkillXpEventCreateManyInput[] = [];
  let progress = { level: 1, xp: 0 };
  let [totalXp, gold, streak] = [0, 0, 0];

  const earn = (
    delta: number,
    reason: LedgerReason,
    refId: string,
    at: Date,
  ) => {
    if (delta === 0) return;
    gold += delta;
    ledger.push({
      characterId: hero.id,
      delta,
      balance: gold,
      reason,
      refId,
      createdAt: at,
    });
  };

  for (let ago = HISTORY_DAYS; ago >= 1; ago--) {
    // One day off just before the current streak began.
    if (ago === STREAK + 1) {
      streak = 0;
      continue;
    }
    const done = quests.filter(
      (_, i) => i === 0 || random() < HABITS[i].chance,
    );
    streak++;
    for (const [i, quest] of done.entries()) {
      const at = daysAgo(ago, 8 + i * 2);
      const reward = computeReward({
        ...quest,
        streakMultiplier: streakMultiplier(streak),
      });
      completions.push({
        questId: quest.id,
        characterId: hero.id,
        completedAt: at,
        periodKey: periodKeyFor(quest.cadence, at, timezone),
        xpAwarded: reward.xp,
        goldAwarded: reward.gold,
      });
      totalXp += reward.xp;
      progress = applyXp(progress, reward.xp);
      earn(reward.gold, LedgerReason.QUEST_REWARD, quest.id, at);
      const skill = skills.get(quest.skillKey!)!;
      Object.assign(
        skill,
        applyXp({ level: skill.level, xp: skill.xp }, reward.xp),
      );
      skill.total += reward.xp;
      skillEvents.push({
        skillId: skill.id,
        amount: reward.xp,
        source: quest.id,
        createdAt: at,
      });
    }
    const bonus = STREAK_MILESTONES[streak];
    if (bonus) {
      earn(
        bonus,
        LedgerReason.STREAK_MILESTONE,
        `streak:${streak}`,
        daysAgo(ago, 20),
      );
    }
  }

  await db.questCompletion.createMany({
    data: completions,
    skipDuplicates: true,
  });
  await db.skillXpEvent.createMany({ data: skillEvents });
  await db.goldLedgerEntry.createMany({ data: ledger });
  for (const s of skills.values()) {
    await db.skill.update({
      where: { id: s.id },
      data: { level: s.level, xp: s.xp, totalXp: s.total },
    });
  }
  await db.streak.update({
    where: { characterId: hero.id },
    data: {
      current: STREAK,
      longest: STREAK,
      freezeCount: 2,
      lastActiveDay: dayKey(new Date(now.getTime() - DAY), timezone),
    },
  });
  await db.character.update({
    where: { id: hero.id },
    data: { level: progress.level, xp: progress.xp, totalXp, gold },
  });
  return quests;
}

async function addBosses(
  db: PrismaClient,
  hero: Character,
  mainQuestId: string,
) {
  const boss = (
    name: string,
    description: string,
    maxHp: number,
    currentHp: number,
    options: object = {},
  ) => {
    const reward = bossReward(maxHp);
    return db.boss.create({
      data: {
        characterId: hero.id,
        name,
        description,
        maxHp,
        currentHp,
        rewardXp: reward.xp,
        rewardGold: reward.gold,
        ...options,
      },
    });
  };
  const launch = await boss(
    L('Запустить свой проект', 'Launch my project'),
    L('Последний рывок до релиза', 'The last push before release'),
    500,
    16, // exactly one HARD quest
    { createdAt: daysAgo(30), deadline: new Date(now.getTime() + 5 * DAY) },
  );
  await db.quest.update({
    where: { id: mainQuestId },
    data: { bossId: launch.id },
  });
  const marathon = await boss(
    L('Полумарафон', 'Half marathon'),
    L('21 километр весной', '21 kilometres in spring'),
    800,
    470,
    { createdAt: daysAgo(20), deadline: new Date(now.getTime() + 90 * DAY) },
  );
  await db.quest.updateMany({
    where: { characterId: hero.id, skillKey: 'fitness' },
    data: { bossId: marathon.id },
  });
  await boss(
    L('Сдать экзамен', 'Pass the exam'),
    L('Повержен в прошлом месяце', 'Defeated last month'),
    300,
    0,
    {
      status: 'DEFEATED',
      createdAt: daysAgo(44),
      defeatedAt: daysAgo(31),
    },
  );
}

async function addExtras(db: PrismaClient, hero: Character) {
  const characterId = hero.id;
  await db.quest.createMany({
    data: [
      {
        characterId,
        title: L('Разобрать личные финансы', 'Review my finances'),
        cadence: QuestCadence.WEEKLY,
        difficulty: Difficulty.MEDIUM,
        skillKey: 'finance',
      },
      {
        characterId,
        title: L('Навестить родителей', 'Visit my parents'),
        cadence: QuestCadence.MONTHLY,
        difficulty: Difficulty.EASY,
        skillKey: 'leadership',
      },
      {
        characterId,
        title: L('Подготовить презентацию', 'Prepare the presentation'),
        cadence: QuestCadence.ONE_OFF,
        difficulty: Difficulty.EPIC,
        skillKey: 'business',
      },
    ],
  });
  const reward = (
    title: string,
    icon: string,
    goldCost: number,
    stock?: number,
  ) => ({ characterId, title, icon, goldCost, stock });
  await db.shopReward.createMany({
    data: [
      reward(
        L('Час игр без угрызений', 'An hour of guilt-free gaming'),
        'gamepad',
        60,
      ),
      reward(L('Любимая пицца', 'Favourite pizza'), 'pizza', 150),
      reward(L('Кино с друзьями', 'Movie with friends'), 'movie', 200, 2),
      reward(L('Новые наушники', 'New headphones'), 'headphones', 2500, 1),
    ],
  });
  const item = (
    itemType: ItemType,
    refKey: string,
    name: string,
    options: object = {},
  ) => ({ characterId, itemType, refKey, name, ...options });
  await db.inventoryItem.createMany({
    data: [
      item(ItemType.TITLE, 'title_pathfinder', 'Pathfinder', {
        equipped: true,
      }),
      item(ItemType.TITLE, 'title_unbroken', 'Unbroken'),
      item(ItemType.COSMETIC_FRAME, 'frame_ember', 'Ember Frame', {
        equipped: true,
      }),
      item(ItemType.COSMETIC_THEME, 'theme_aurora', 'Aurora Theme'),
      item(
        ItemType.CONSUMABLE_ENERGY_POTION,
        'energy_potion',
        'Energy Potion',
        { quantity: 2 },
      ),
      item(ItemType.CONSUMABLE_STREAK_FREEZE, 'streak_freeze', 'Streak Freeze'),
    ],
  });
  await db.subscription.create({
    data: {
      userId: hero.userId,
      tier: 'PREMIUM',
      status: 'ACTIVE',
      currentPeriodEnd: new Date(now.getTime() + 365 * DAY),
    },
  });
  const seasonId = await ensureActiveSeason(db);
  const reached = await db.battlePassTier.findMany({
    where: { seasonId, tier: { lte: 7 } },
    orderBy: { tier: 'asc' },
  });
  await db.battlePassProgress.create({
    data: {
      characterId,
      seasonId,
      xp: reached[reached.length - 1].xpRequired + 60,
      tier: 7,
      claimedTiers: [1, 2, 3, 4],
      claimedPremiumTiers: [1, 2, 3],
    },
  });
}

async function addSocial(
  db: PrismaClient,
  hero: Character,
  friends: Character[],
) {
  const [mira, leo, nika, tim] = friends;
  const members = [
    { characterId: hero.id, role: 'LEADER' as const, weeklyXp: 340 },
    { characterId: mira.id, role: 'OFFICER' as const, weeklyXp: 365 },
    { characterId: leo.id, role: 'MEMBER' as const, weeklyXp: 210 },
    { characterId: nika.id, role: 'MEMBER' as const, weeklyXp: 280 },
    { characterId: tim.id, role: 'MEMBER' as const, weeklyXp: 95 },
  ];
  const goal = 1300;
  const guild = await db.guild.create({
    data: {
      name: L('Рассветные рейдеры', 'Dawn Raiders'),
      tag: 'DEMO',
      description: L(
        'Встаём рано и помогаем друг другу',
        'We rise early and help each other',
      ),
      xp: 18450n,
      level: 6,
      inviteCode: 'DEMQ2026',
      members: { create: members },
      missions: {
        create: [
          {
            title: L('1300 XP за неделю', '1,300 XP this week'),
            targetValue: goal,
            currentValue: goal - 10, // the next quest completes it
            metric: 'XP',
            rewardGold: missionGold('XP', goal, members.length),
            expiresAt: new Date(now.getTime() + 3 * DAY),
          },
          {
            title: L('50 квестов вместе', '50 quests together'),
            targetValue: 50,
            currentValue: 31,
            metric: 'QUESTS_COMPLETED',
            rewardGold: missionGold('QUESTS_COMPLETED', 50, members.length),
            expiresAt: new Date(now.getTime() + 5 * DAY),
          },
        ],
      },
    },
  });
  const chat: [Character, string, number][] = [
    [
      mira,
      L('Доброе утро! Кто сегодня бегает?', 'Morning! Who runs today?'),
      95,
    ],
    [nika, L('Я уже, 5 км 💪', 'Already did, 5 km 💪'), 88],
    [
      leo,
      L(
        'До цели недели осталось совсем чуть-чуть!',
        'We are so close to the weekly goal!',
      ),
      40,
    ],
    [
      hero,
      L('Сегодня добиваю босса — проект в релиз', 'Finishing my boss today'),
      25,
    ],
    [mira, L('Держим кулаки ⚔️', 'Fingers crossed ⚔️'), 12],
  ];
  await db.guildMessage.createMany({
    data: chat.map(([author, body, minutes]) => ({
      guildId: guild.id,
      characterId: author.id,
      body,
      createdAt: new Date(now.getTime() - minutes * 60_000),
    })),
  });

  const duel = (
    challengerId: string,
    opponentId: string,
    options: object = {},
  ) => ({
    challengerId,
    opponentId,
    metric: 'XP' as const,
    startAt: daysAgo(4),
    endAt: new Date(now.getTime() + 3 * DAY),
    ...options,
  });
  await db.pvpChallenge.createMany({
    data: [
      duel(hero.id, mira.id, {
        status: 'ACTIVE',
        challengerScore: 340,
        opponentScore: 365, // one HARD quest takes the lead
      }),
      duel(tim.id, hero.id, {
        status: 'PENDING',
        metric: 'QUESTS_COMPLETED',
        startAt: now,
      }),
      duel(hero.id, leo.id, {
        status: 'FINISHED',
        challengerScore: 412,
        opponentScore: 377,
        winnerId: hero.id,
        startAt: daysAgo(14),
        endAt: daysAgo(7),
        createdAt: daysAgo(14),
      }),
    ],
  });
}

async function main() {
  if (process.env.DEMO_MODE !== 'true') {
    throw new Error('Set DEMO_MODE=true to load demo data');
  }
  const db = new PrismaService();
  try {
    const demo = { user: { email: { endsWith: DOMAIN } } };
    await db.guild.deleteMany({
      where: { members: { some: { character: demo } } },
    });
    await db.user.deleteMany({ where: demo.user });
    await syncAchievementCatalog(db);

    const passwordHash = await new PasswordHasher().hash(password);
    const hero = await createPlayer(
      db,
      'hero',
      L('Алекс', 'Alex'),
      CharacterClass.MAGE,
      passwordHash,
    );
    const friends: Character[] = [];
    for (const [login, name, characterClass, level] of FRIENDS) {
      friends.push(
        // Friends sign in with the same password, to show two devices at once.
        await createPlayer(
          db,
          login,
          name,
          characterClass,
          passwordHash,
          level,
        ),
      );
    }

    const quests = await playHistory(db, hero);
    await addBosses(db, hero, quests[0].id);
    await addExtras(db, hero);
    await addSocial(db, hero, friends);

    // Achievements for that history, through the real engine.
    const characters = new CharacterService(new PrismaCharacterRepository(db));
    await new AchievementsService(db, characters).evaluate(hero.id);
    const unlocked = await db.characterAchievement.findMany({
      where: { characterId: hero.id, unlockedAt: { not: null } },
      orderBy: { achievementId: 'asc' },
    });
    for (const [i, a] of unlocked.entries()) {
      await db.characterAchievement.update({
        where: { id: a.id },
        data: { unlockedAt: daysAgo(3 + i * 4) },
      });
    }

    // Leave the hero a few XP short of the next level.
    const c = await db.character.findUniqueOrThrow({ where: { id: hero.id } });
    const missing = 25;
    const xp = xpForLevel(c.level) - missing;
    await db.character.update({
      where: { id: c.id },
      data: {
        xp,
        totalXp: { increment: xp - c.xp },
        activeTitle: 'Pathfinder',
        maxHp: maxHpForLevel(c.level),
        hp: maxHpForLevel(c.level) - 14,
        maxEnergy: maxEnergyForLevel(c.level),
        energy: maxEnergyForLevel(c.level),
        energyUpdatedAt: now,
      },
    });
    // eslint-disable-next-line no-console
    console.log(
      `Demo ready: hero${DOMAIN} (level ${c.level}, ${c.gold} gold), ` +
        `${FRIENDS.map(([login]) => login).join(', ')}${DOMAIN}; password "${password}"`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Demo seed failed:', err);
  process.exit(1);
});
