import { Difficulty, QuestCadence } from '@prisma/client';
import { currentEnergy, maxEnergyForLevel } from './energy';
import { bossReward, computeReward, streakMultiplier } from './rewards';

describe('rewards', () => {
  const medium = {
    cadence: QuestCadence.DAILY,
    difficulty: Difficulty.MEDIUM,
  };

  it('returns the cadence base for MEDIUM difficulty', () => {
    expect(computeReward(medium)).toEqual({
      xp: 20,
      gold: 10,
      energyCost: 10,
      damage: 10,
      fatigued: false,
    });
  });

  it('scales with difficulty, cadence and streak', () => {
    const epic = computeReward({ ...medium, difficulty: Difficulty.EPIC });
    expect(epic).toMatchObject({ xp: 50, gold: 23, energyCost: 20 });
    const monthly = computeReward({
      ...medium,
      cadence: QuestCadence.MONTHLY,
    });
    expect(monthly).toMatchObject({ xp: 50, gold: 25 });
    expect(computeReward({ ...medium, streakMultiplier: 1.5 }).xp).toBe(30);
  });

  it('shrinks rewards with the energy that is left', () => {
    expect(computeReward({ ...medium, availableEnergy: 5 })).toEqual({
      xp: 10,
      gold: 5,
      energyCost: 5,
      damage: 5,
      fatigued: true,
    });
    expect(computeReward({ ...medium, availableEnergy: 0 })).toEqual({
      xp: 0,
      gold: 0,
      energyCost: 0,
      damage: 0,
      fatigued: true,
    });
  });

  it('caps the boss payout', () => {
    expect(bossReward(500)).toEqual({ xp: 500, gold: 250 });
    expect(bossReward(5_000_000)).toEqual({ xp: 10_000, gold: 5_000 });
  });

  it('rewards longer streaks more, with a ceiling', () => {
    expect([1, 3, 7, 14, 30, 100, 999].map(streakMultiplier)).toEqual([
      1, 1.05, 1.1, 1.2, 1.3, 1.5, 1.5,
    ]);
  });
});

describe('energy', () => {
  const at = new Date('2026-07-25T12:00:00Z');
  const hoursLater = (h: number) => new Date(at.getTime() + h * 3600000);
  const empty = { energy: 0, maxEnergy: 100, energyUpdatedAt: at };

  it('refills an empty bar in 24 hours and never overflows', () => {
    expect(currentEnergy(empty, at)).toBe(0);
    expect(currentEnergy(empty, hoursLater(12))).toBe(50);
    expect(currentEnergy(empty, hoursLater(24))).toBe(100);
    expect(currentEnergy(empty, hoursLater(240))).toBe(100);
  });

  it('grows the cap every second level', () => {
    expect([1, 2, 3, 10].map(maxEnergyForLevel)).toEqual([100, 100, 105, 120]);
  });
});
