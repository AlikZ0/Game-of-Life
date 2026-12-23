import { Prisma, PrismaClient } from '@prisma/client';
import { ACHIEVEMENT_CATALOG } from '../domain/achievement-catalog';

/**
 * Brings the `achievements` table in line with the catalogue in code. Cheap and
 * idempotent: it runs on every start and may run on several replicas at once.
 */
export async function syncAchievementCatalog(
  db: Pick<PrismaClient, 'achievement'>,
): Promise<number> {
  const rows = ACHIEVEMENT_CATALOG.map((def) => ({
    id: def.id,
    name: def.name,
    description: def.description,
    rarity: def.rarity,
    icon: def.icon,
    category: def.category,
    rewardXp: def.rewardXp,
    rewardGold: def.rewardGold,
    criteria: def.criteria as unknown as Prisma.InputJsonValue,
    isSecret: def.isSecret ?? false,
  }));
  await db.achievement.createMany({ data: rows, skipDuplicates: true });

  const stored = new Map(
    (await db.achievement.findMany()).map((a) => [a.id, a]),
  );
  for (const { id, ...data } of rows) {
    const row = stored.get(id);
    const changed =
      !row ||
      row.name !== data.name ||
      row.description !== data.description ||
      row.rarity !== data.rarity ||
      row.icon !== data.icon ||
      row.category !== data.category ||
      row.rewardXp !== data.rewardXp ||
      row.rewardGold !== data.rewardGold ||
      row.isSecret !== data.isSecret;
    if (changed) await db.achievement.update({ where: { id }, data });
  }
  return rows.length;
}
