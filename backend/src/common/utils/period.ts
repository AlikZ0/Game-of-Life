import { QuestCadence } from '@prisma/client';

const DAY_MS = 86400000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** True when `tz` is an IANA zone this runtime knows (e.g. "Europe/Kyiv"). */
export function isValidTimezone(tz: string): boolean {
  // Intl also takes raw offsets ("+05:00"), which PostgreSQL reads inverted.
  if (!/^[A-Za-z]/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(tz, f);
  }
  return f;
}

/** Calendar day (YYYY-MM-DD) and hour (0..23) of an instant in a time zone. */
export function localParts(
  at: Date,
  tz = 'UTC',
): { day: string; hour: number } {
  const parts: Record<string, string> = {};
  for (const p of formatter(tz).formatToParts(at)) parts[p.type] = p.value;
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

/** Local calendar day (YYYY-MM-DD) used for daily quests and streaks. */
export function dayKey(at: Date = new Date(), tz = 'UTC'): string {
  return localParts(at, tz).day;
}

/** Whole calendar days between two YYYY-MM-DD keys (`to - from`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a YYYY-MM-DD key. */
export function isoWeekday(day: string): number {
  return new Date(day).getUTCDay() || 7;
}

/**
 * ISO-8601 week key, e.g. `2026-W30`. The year is the ISO week-numbering year,
 * which differs from the calendar year around 1 January: 2024-12-31 belongs to
 * 2025-W01 and 2027-01-01 to 2026-W53.
 */
export function isoWeekKey(day: string): string {
  const d = new Date(day);
  // The Thursday of a week decides which year the week belongs to.
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  const week = Math.ceil(
    ((d.getTime() - Date.UTC(year, 0, 1)) / DAY_MS + 1) / 7,
  );
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/**
 * Derives the "period key" that scopes a quest completion, enabling
 * idempotent recurring completions via the unique (questId, periodKey) index.
 *   DAILY   -> 2026-07-25
 *   WEEKLY  -> 2026-W30   (ISO week)
 *   MONTHLY -> 2026-07
 *   ONE_OFF -> once       (a quest can be completed exactly one time)
 * Periods roll over at the player's own midnight, hence the time zone.
 */
export function periodKeyFor(
  cadence: QuestCadence,
  at: Date = new Date(),
  tz = 'UTC',
): string {
  const day = dayKey(at, tz);
  switch (cadence) {
    case 'DAILY':
      return day;
    case 'WEEKLY':
      return isoWeekKey(day);
    case 'MONTHLY':
      return day.slice(0, 7);
    case 'ONE_OFF':
    default:
      return 'once';
  }
}
