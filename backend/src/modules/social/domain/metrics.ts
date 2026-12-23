import { PvpMetric } from '@prisma/client';

/**
 * Metrics the server can measure itself. The other enum values (study and
 * workout minutes, steps) need timers or health integrations that don't exist
 * yet, so duels and missions on them can't be created.
 */
export const SCORED_METRICS: PvpMetric[] = [
  PvpMetric.XP,
  PvpMetric.QUESTS_COMPLETED,
];

const MAX_MISSION_GOLD_PER_MEMBER = 500;

/**
 * Gold each member gets for a mission. The pool follows from the target (half
 * the XP, or 10 gold per quest) and is split between the members, so a mission
 * pays about as much as the work that went into it.
 */
export function missionGold(
  metric: PvpMetric,
  targetValue: number,
  members: number,
): number {
  const pool = metric === PvpMetric.XP ? targetValue / 2 : targetValue * 10;
  return Math.min(
    MAX_MISSION_GOLD_PER_MEMBER,
    Math.floor(pool / Math.max(1, members)),
  );
}
