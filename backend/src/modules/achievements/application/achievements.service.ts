import {
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { LedgerReason, Prisma } from '@prisma/client';
import { lockCharacter } from '../../../infra/prisma/locks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { CharacterService } from '../../character/application/character.service';
import { syncAchievementCatalog } from '../infrastructure/sync-catalog';
import {
  ACHIEVEMENT_CATALOG,
  AchievementDef,
} from '../domain/achievement-catalog';

@Injectable()
export class AchievementsService implements OnApplicationBootstrap {
  constructor(
    private readonly prisma: PrismaService,
    private readonly characters: CharacterService,
  ) {}

  /** The catalogue lives in code; its rows are what unlocks refer to. */
  async onApplicationBootstrap(): Promise<void> {
    await syncAchievementCatalog(this.prisma);
  }

  /** List every achievement with the character's unlock status + progress. */
  async list(characterId: string) {
    const unlocked = await this.prisma.characterAchievement.findMany({
      where: { characterId },
    });
    const byId = new Map(unlocked.map((u) => [u.achievementId, u]));
    return ACHIEVEMENT_CATALOG.map((def) => ({
      ...def,
      unlocked: Boolean(byId.get(def.id)?.unlockedAt),
      progress: byId.get(def.id)?.progress ?? 0,
    }));
  }

  /**
   * Recompute which achievements the character has newly earned and grant their
   * rewards. Runs after meaningful events, normally in the worker. Unlock and
   * reward are one transaction under the character lock, so a failure leaves
   * nothing behind and parallel runs can't pay twice.
   */
  async evaluate(characterId: string): Promise<AchievementDef[]> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockCharacter(tx, characterId))) {
        throw new NotFoundException('Character not found');
      }
      const known = await tx.characterAchievement.findMany({
        where: { characterId },
        select: { achievementId: true, progress: true, unlockedAt: true },
      });
      const byId = new Map(known.map((a) => [a.achievementId, a]));
      const stats = await this.gatherStats(tx, characterId);
      const newlyUnlocked: AchievementDef[] = [];

      for (const def of ACHIEVEMENT_CATALOG) {
        const before = byId.get(def.id);
        if (before?.unlockedAt) continue;
        const value = this.statValue(stats, def);
        const progress = Math.min(1, value / def.criteria.threshold);
        if (progress === (before?.progress ?? 0)) continue;

        const state = {
          progress,
          unlockedAt: progress >= 1 ? new Date() : null,
        };
        await tx.characterAchievement.upsert({
          where: {
            characterId_achievementId: { characterId, achievementId: def.id },
          },
          create: { characterId, achievementId: def.id, ...state },
          update: state,
        });
        if (progress < 1) continue;

        if (def.rewardXp || def.rewardGold) {
          await this.characters.awardRewards(
            {
              characterId,
              xp: def.rewardXp,
              gold: def.rewardGold,
              reason: LedgerReason.ACHIEVEMENT_REWARD,
              refId: def.id,
            },
            tx,
          );
        }
        newlyUnlocked.push(def);
      }
      return newlyUnlocked;
    });
  }

  private async gatherStats(tx: Prisma.TransactionClient, characterId: string) {
    const [questsCompleted, character, streak, bossesDefeated, goldEarned] =
      await Promise.all([
        tx.questCompletion.count({ where: { characterId } }),
        tx.character.findUniqueOrThrow({ where: { id: characterId } }),
        tx.streak.findUnique({ where: { characterId } }),
        tx.boss.count({ where: { characterId, status: 'DEFEATED' } }),
        tx.goldLedgerEntry.aggregate({
          where: { characterId, delta: { gt: 0 } },
          _sum: { delta: true },
        }),
      ]);
    return {
      QUESTS_COMPLETED: questsCompleted,
      CHARACTER_LEVEL: character.level,
      STREAK_DAYS: streak?.longest ?? 0,
      BOSSES_DEFEATED: bossesDefeated,
      GOLD_EARNED: goldEarned._sum.delta ?? 0,
    };
  }

  private statValue(
    stats: Record<string, number>,
    def: AchievementDef,
  ): number {
    return stats[def.criteria.type] ?? 0;
  }
}
