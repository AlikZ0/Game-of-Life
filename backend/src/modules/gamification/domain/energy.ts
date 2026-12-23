const DAY_MS = 86400000;
export const HP_PER_LEVEL = 10;

export function maxHpForLevel(level: number): number {
  return 100 + (level - 1) * HP_PER_LEVEL;
}

/** Energy cap grows by 5 every second level. */
export function maxEnergyForLevel(level: number): number {
  return 100 + Math.floor((level - 1) / 2) * 5;
}

/**
 * Energy after regeneration. An empty bar refills in 24 hours; the value is
 * computed on read from the last write, so no background job is needed.
 */
export function currentEnergy(
  c: { energy: number; maxEnergy: number; energyUpdatedAt: Date },
  now: Date = new Date(),
): number {
  const elapsed = Math.max(0, now.getTime() - c.energyUpdatedAt.getTime());
  const regenerated = Math.floor((c.maxEnergy * elapsed) / DAY_MS);
  return Math.min(c.maxEnergy, c.energy + regenerated);
}
