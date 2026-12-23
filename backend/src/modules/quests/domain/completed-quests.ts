import { Prisma, Quest } from '@prisma/client';
import { periodKeyFor } from '../../../common/utils/period';

/** Which of `quests` are done in their current period — one query for all. */
export async function completedQuestIds(
  db: Pick<Prisma.TransactionClient, 'questCompletion'>,
  quests: Pick<Quest, 'id' | 'cadence'>[],
  timezone: string,
  now: Date = new Date(),
): Promise<Set<string>> {
  if (quests.length === 0) return new Set();
  const keyOf = new Map(
    quests.map((q) => [q.id, periodKeyFor(q.cadence, now, timezone)]),
  );
  const rows = await db.questCompletion.findMany({
    where: {
      questId: { in: [...keyOf.keys()] },
      periodKey: { in: [...new Set(keyOf.values())] },
    },
    select: { questId: true, periodKey: true },
  });
  return new Set(
    rows
      .filter((r) => keyOf.get(r.questId) === r.periodKey)
      .map((r) => r.questId),
  );
}
