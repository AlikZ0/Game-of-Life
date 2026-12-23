import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ItemType, LedgerReason, Prisma, Season } from '@prisma/client';
import { lockCharacter } from '../../../infra/prisma/locks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { CharacterService } from '../../character/application/character.service';
import { TierReward } from '../domain/season-catalog';
import { ensureActiveSeason } from '../infrastructure/ensure-season';
import { SubscriptionService } from './subscription.service';

type Db = Prisma.TransactionClient;

/**
 * Seasonal Battle Pass: characters earn season XP by playing, which advances
 * their tier. Each tier has a free reward and one for Premium subscribers;
 * whoever subscribes later can still claim the premium rewards of tiers already
 * reached. Rewards are claimed explicitly.
 */
@Injectable()
export class BattlePassService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BattlePassService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly characters: CharacterService,
    private readonly subscriptions: SubscriptionService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await ensureActiveSeason(this.prisma);
  }

  /** Roll over to the next season shortly after the previous one ends. */
  @Cron(CronExpression.EVERY_HOUR)
  async rollSeason(): Promise<void> {
    await ensureActiveSeason(this.prisma).catch((err) =>
      this.logger.error(`Season rollover failed: ${String(err)}`),
    );
  }

  /** The active season, its tiers, and this character's progress. */
  async current(characterId: string, userId: string) {
    const season = await this.activeSeason(this.prisma);
    if (!season) throw new NotFoundException('No active season');
    const [tiers, progress, isPremium] = await Promise.all([
      this.prisma.battlePassTier.findMany({
        where: { seasonId: season.id },
        orderBy: { tier: 'asc' },
      }),
      this.prisma.battlePassProgress.findUnique({
        where: { characterId_seasonId: { characterId, seasonId: season.id } },
      }),
      this.subscriptions.isPremium(userId),
    ]);

    return {
      season: {
        id: season.id,
        name: season.name,
        startAt: season.startAt,
        endAt: season.endAt,
      },
      tiers,
      progress: {
        xp: progress?.xp ?? 0,
        tier: progress?.tier ?? 0,
        isPremium,
        claimedTiers: progress?.claimedTiers ?? [],
        claimedPremiumTiers: progress?.claimedPremiumTiers ?? [],
      },
    };
  }

  /**
   * Claim everything available on a reached tier: the free reward and, for
   * subscribers, the premium one. Marking and granting happen in one
   * transaction under the character lock, so nothing is paid twice.
   */
  async claim(characterId: string, userId: string, tier: number) {
    const isPremium = await this.subscriptions.isPremium(userId);
    return this.prisma.$transaction(async (tx) => {
      await lockCharacter(tx, characterId);
      const season = await this.activeSeason(tx);
      if (!season) throw new NotFoundException('No active season');
      const key = {
        characterId_seasonId: { characterId, seasonId: season.id },
      };
      const progress = await tx.battlePassProgress.findUnique({ where: key });
      if (!progress || tier > progress.tier) {
        throw new BadRequestException('Tier not yet reached');
      }
      const tierRow = await tx.battlePassTier.findUnique({
        where: { seasonId_tier: { seasonId: season.id, tier } },
      });
      if (!tierRow) throw new NotFoundException('Tier not found');

      const free = tierRow.freeReward as unknown as TierReward | null;
      const premium = tierRow.premiumReward as unknown as TierReward | null;
      const takeFree = !!free && !progress.claimedTiers.includes(tier);
      const premiumOpen =
        !!premium && !progress.claimedPremiumTiers.includes(tier);
      const takePremium = premiumOpen && isPremium;
      if (!takeFree && !takePremium) {
        if (premiumOpen && !free) {
          throw new ForbiddenException(
            'Premium pass required to claim this tier',
          );
        }
        throw new BadRequestException('Tier already claimed');
      }

      const rewards: TierReward[] = [];
      if (takeFree) rewards.push(free);
      if (takePremium) rewards.push(premium);
      for (const reward of rewards) {
        await this.grant(tx, characterId, reward, `${season.id}:tier:${tier}`);
      }
      const updated = await tx.battlePassProgress.update({
        where: key,
        data: {
          claimedTiers: takeFree ? { push: tier } : undefined,
          claimedPremiumTiers: takePremium ? { push: tier } : undefined,
        },
      });
      return {
        claimedTiers: updated.claimedTiers,
        claimedPremiumTiers: updated.claimedPremiumTiers,
        rewards,
      };
    });
  }

  /**
   * Add season XP and advance the tier, inside the caller's transaction. A
   * no-op between seasons.
   */
  async addXp(tx: Db, characterId: string, amount: number): Promise<void> {
    if (amount <= 0) return;
    const season = await this.activeSeason(tx);
    if (!season) return;
    // The atomic upsert locks the row, so the tier below matches its XP.
    const progress = await tx.battlePassProgress.upsert({
      where: { characterId_seasonId: { characterId, seasonId: season.id } },
      update: { xp: { increment: amount } },
      create: { characterId, seasonId: season.id, xp: amount },
    });
    const reached = await tx.battlePassTier.findFirst({
      where: { seasonId: season.id, xpRequired: { lte: progress.xp } },
      orderBy: { tier: 'desc' },
      select: { tier: true },
    });
    if (reached && reached.tier !== progress.tier) {
      await tx.battlePassProgress.update({
        where: { id: progress.id },
        data: { tier: reached.tier },
      });
    }
  }

  private async grant(
    tx: Db,
    characterId: string,
    reward: TierReward,
    refId: string,
  ): Promise<void> {
    if (reward.type !== 'item') {
      await this.characters.awardRewards(
        {
          characterId,
          xp: reward.type === 'xp' ? reward.amount : 0,
          gold: reward.type === 'gold' ? reward.amount : 0,
          reason: LedgerReason.BATTLE_PASS,
          refId,
        },
        tx,
      );
      return;
    }
    const itemType = reward.itemType ?? ItemType.COSMETIC_AVATAR;
    const refKey = reward.refKey ?? 'season_item';
    const stackable = itemType.startsWith('CONSUMABLE');
    const existing = await tx.inventoryItem.findFirst({
      where: { characterId, itemType, refKey },
    });
    if (existing) {
      // A cosmetic that is already owned isn't handed out again.
      if (stackable) {
        await tx.inventoryItem.update({
          where: { id: existing.id },
          data: { quantity: { increment: reward.amount } },
        });
      }
      return;
    }
    await tx.inventoryItem.create({
      data: {
        characterId,
        itemType,
        refKey,
        name: reward.name ?? refKey,
        quantity: reward.amount,
      },
    });
  }

  private activeSeason(db: Db): Promise<Season | null> {
    const now = new Date();
    return db.season.findFirst({
      where: { isActive: true, startAt: { lte: now }, endAt: { gt: now } },
      orderBy: { startAt: 'desc' },
    });
  }
}
