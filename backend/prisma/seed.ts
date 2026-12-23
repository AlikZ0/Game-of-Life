import { PrismaClient } from '@prisma/client';
import { syncAchievementCatalog } from '../src/modules/achievements/infrastructure/sync-catalog';
import { ensureActiveSeason } from '../src/modules/monetization/infrastructure/ensure-season';

/**
 * Loads reference data by hand. The API and the worker do the same on every
 * start, so this is only needed to fill a database without starting them.
 */
async function main() {
  const prisma = new PrismaClient();
  try {
    const achievements = await syncAchievementCatalog(prisma);
    const season = await ensureActiveSeason(prisma);
    // eslint-disable-next-line no-console
    console.log(`Seed complete: ${achievements} achievements, ${season}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Seed failed:', err);
  process.exit(1);
});
