import { Difficulty, QuestCadence } from '@prisma/client';

/**
 * Difficulty → reward/cost multipliers. Base quest rewards are authored as
 * "MEDIUM" values; the engine scales them at completion time. This keeps the
 * economy balanced and makes difficulty a meaningful choice.
 */
export const DIFFICULTY_MULTIPLIERS: Record<
  Difficulty,
  { xp: number; gold: number; energy: number; damage: number }
> = {
  TRIVIAL: { xp: 0.5, gold: 0.5, energy: 0.5, damage: 0.5 },
  EASY: { xp: 0.75, gold: 0.75, energy: 0.75, damage: 0.75 },
  MEDIUM: { xp: 1.0, gold: 1.0, energy: 1.0, damage: 1.0 },
  HARD: { xp: 1.6, gold: 1.5, energy: 1.4, damage: 1.6 },
  EPIC: { xp: 2.5, gold: 2.25, energy: 2.0, damage: 2.5 },
};

/**
 * Base rewards by cadence. Rewards are always derived here, on the server; the
 * client never supplies them, so XP and gold mean the same for every player.
 */
export const CADENCE_BASE: Record<
  QuestCadence,
  { xp: number; gold: number; energy: number; damage: number }
> = {
  DAILY: { xp: 20, gold: 10, energy: 10, damage: 10 },
  ONE_OFF: { xp: 20, gold: 10, energy: 10, damage: 10 },
  WEEKLY: { xp: 30, gold: 15, energy: 15, damage: 15 },
  MONTHLY: { xp: 50, gold: 25, energy: 25, damage: 25 },
};

export const BOSS_MIN_HP = 10;
export const BOSS_MAX_HP = 10_000;

/** A boss pays out in proportion to the work needed to defeat it. */
export function bossReward(maxHp: number): { xp: number; gold: number } {
  const hp = Math.min(maxHp, BOSS_MAX_HP);
  return { xp: hp, gold: Math.floor(hp / 2) };
}

export interface RewardBundle {
  xp: number;
  gold: number;
  energyCost: number;
  damage: number;
}

export interface RewardInput {
  cadence: QuestCadence;
  difficulty: Difficulty;
  /** Optional streak bonus multiplier (e.g. 1.1 at a 7-day streak). */
  streakMultiplier?: number;
  /** Energy the character has right now; omitted = enough. */
  availableEnergy?: number;
}

/**
 * Final rewards for completing a quest, rounded to whole units.
 *
 * Energy is a soft daily cap: when less is left than the quest costs, the
 * rewards shrink in proportion, down to nothing at zero energy. The completion
 * itself (and the streak) always counts.
 */
export function computeReward(
  input: RewardInput,
): RewardBundle & { fatigued: boolean } {
  const base = CADENCE_BASE[input.cadence];
  const m = DIFFICULTY_MULTIPLIERS[input.difficulty];
  const streak = input.streakMultiplier ?? 1;
  const cost = Math.round(base.energy * m.energy);
  const available = input.availableEnergy ?? cost;
  const share = Math.min(1, Math.max(0, available) / cost);
  return {
    xp: Math.round(base.xp * m.xp * streak * share),
    gold: Math.round(base.gold * m.gold * streak * share),
    energyCost: Math.min(cost, Math.max(0, available)),
    damage: Math.round(base.damage * m.damage * share),
    fatigued: share < 1,
  };
}

/**
 * Streak → reward multiplier. Gentle, capped bonus that rewards consistency
 * without punishing a missed day too harshly (healthy engagement).
 */
export function streakMultiplier(streakDays: number): number {
  if (streakDays >= 100) return 1.5;
  if (streakDays >= 30) return 1.3;
  if (streakDays >= 14) return 1.2;
  if (streakDays >= 7) return 1.1;
  if (streakDays >= 3) return 1.05;
  return 1.0;
}
