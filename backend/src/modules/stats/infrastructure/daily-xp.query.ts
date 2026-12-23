import { Prisma } from '@prisma/client';

export interface DailyXp {
  date: string;
  xp: number;
}

/**
 * XP per local calendar day, grouped by the database. Timestamps are stored in
 * UTC without a zone, hence the double AT TIME ZONE.
 */
export function xpByDay(
  db: { $queryRaw: Prisma.TransactionClient['$queryRaw'] },
  source: 'quests' | 'skills',
  characterId: string,
  days: number,
  timezone: string,
): Promise<DailyXp[]> {
  const since = new Date(Date.now() - days * 86400000);
  if (source === 'quests') {
    return db.$queryRaw<DailyXp[]>`
      SELECT to_char("completed_at" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS "date",
             SUM("xp_awarded")::int AS "xp"
      FROM "quest_completions"
      WHERE "character_id" = ${characterId} AND "completed_at" >= ${since}
      GROUP BY 1 ORDER BY 1`;
  }
  return db.$queryRaw<DailyXp[]>`
    SELECT to_char(e."created_at" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS "date",
           SUM(e."amount")::int AS "xp"
    FROM "skill_xp_events" e JOIN "skills" s ON s."id" = e."skill_id"
    WHERE s."character_id" = ${characterId} AND e."created_at" >= ${since}
    GROUP BY 1 ORDER BY 1`;
}
