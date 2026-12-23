import { Prisma, PrismaClient } from '@prisma/client';
import { quarterSeason, seasonTiers } from '../domain/season-catalog';

/**
 * Makes sure a season is running at `now`, creating the current quarter's one
 * with its tiers if needed. Idempotent and safe to run on several replicas.
 */
export async function ensureActiveSeason(
  db: Pick<PrismaClient, 'season' | '$transaction'>,
  now: Date = new Date(),
): Promise<string> {
  const running = await db.season.findFirst({
    where: { isActive: true, startAt: { lte: now }, endAt: { gt: now } },
    select: { id: true },
  });
  if (running) return running.id;

  const season = quarterSeason(now);
  await db.$transaction(async (tx) => {
    await tx.season.createMany({ data: [season], skipDuplicates: true });
    await tx.battlePassTier.createMany({
      data: seasonTiers().map((t) => ({
        seasonId: season.id,
        tier: t.tier,
        xpRequired: t.xpRequired,
        freeReward: t.freeReward as unknown as Prisma.InputJsonValue,
        premiumReward: t.premiumReward as unknown as Prisma.InputJsonValue,
      })),
      skipDuplicates: true,
    });
  });
  return season.id;
}
