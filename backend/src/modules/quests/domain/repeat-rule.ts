import { Prisma, QuestCadence } from '@prisma/client';
import { isoWeekday } from '../../../common/utils/period';

/** Weekdays (1..7) a quest is limited to, or null when it is due every day. */
export function daysOfWeek(rule: Prisma.JsonValue | null): number[] | null {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return null;
  const days = rule.daysOfWeek;
  if (!Array.isArray(days)) return null;
  const valid = days.filter((d): d is number => typeof d === 'number');
  return valid.length ? valid : null;
}

/** Whether the quest can be done on `day` (YYYY-MM-DD, player's zone). */
export function isDueOn(
  quest: { cadence: QuestCadence; repeatRule: Prisma.JsonValue | null },
  day: string,
): boolean {
  if (quest.cadence !== QuestCadence.DAILY) return true;
  const days = daysOfWeek(quest.repeatRule);
  return !days || days.includes(isoWeekday(day));
}
