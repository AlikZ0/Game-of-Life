import { ConflictException, Injectable } from '@nestjs/common';
import { LedgerReason, Prisma, Streak } from '@prisma/client';
import { dayKey, daysBetween } from '../../../common/utils/period';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { CharacterService } from '../../character/application/character.service';
import { SubscriptionService } from '../../monetization/application/subscription.service';

/** Streak milestones → bonus gold granted the day the milestone is reached. */
export const STREAK_MILESTONES: Record<number, number> = {
  3: 25,
  7: 75,
  14: 150,
  30: 400,
  60: 1000,
  100: 2500,
  365: 15000,
};

/** Streak milestones → freezes, so consistency buys forgiveness. */
export const FREEZE_MILESTONES: Record<number, number> = {
  7: 1,
  14: 1,
  30: 2,
  60: 2,
};

export const FREEZE_PRICE = 40;
export const FREEZE_CAP_FREE = 3;
export const FREEZE_CAP_PREMIUM = 5;

export interface StreakState {
  current: number;
  longest: number;
  freezeCount: number;
  lastActiveDay: string | null;
  milestoneReached?: number;
  bonusGold?: number;
}

@Injectable()
export class StreaksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly characters: CharacterService,
    private readonly subscriptions: SubscriptionService,
  ) {}

  /** The streak as of today: a gap that freezes can't cover shows as 0. */
  async get(
    characterId: string,
    timezone = 'UTC',
    now: Date = new Date(),
  ): Promise<StreakState> {
    const streak = await this.prisma.streak.findUnique({
      where: { characterId },
    });
    if (!streak) {
      return { current: 0, longest: 0, freezeCount: 0, lastActiveDay: null };
    }
    const missed = this.missedDays(streak.lastActiveDay, dayKey(now, timezone));
    return {
      ...this.toState(streak),
      current: missed > streak.freezeCount ? 0 : streak.current,
    };
  }

  /**
   * Registers activity for the player's local "today", inside the transaction
   * that records the completion. Extends the streak once per day, spends one
   * freeze per missed day, and restarts at 1 when the freezes don't cover the
   * gap. Returns any milestone hit for reward granting.
   */
  async registerActivity(
    characterId: string,
    timezone = 'UTC',
    tx: Prisma.TransactionClient = this.prisma,
    now: Date = new Date(),
  ): Promise<StreakState> {
    const today = dayKey(now, timezone);
    const streak =
      (await tx.streak.findUnique({ where: { characterId } })) ??
      (await tx.streak.create({ data: { characterId } }));

    // A zone change can move "today" back; that day was already counted.
    if (streak.lastActiveDay && streak.lastActiveDay >= today) {
      return this.toState(streak);
    }

    const missed = this.missedDays(streak.lastActiveDay, today);
    const covered = missed <= streak.freezeCount;
    const current = covered ? streak.current + 1 : 1;
    const bonusGold = STREAK_MILESTONES[current];
    const kept = covered ? streak.freezeCount - missed : streak.freezeCount;

    const updated = await tx.streak.update({
      where: { characterId },
      data: {
        current,
        longest: Math.max(streak.longest, current),
        // Earned freezes never push past the free cap; paid ones may exceed it.
        freezeCount: Math.max(
          kept,
          Math.min(FREEZE_CAP_FREE, kept + (FREEZE_MILESTONES[current] ?? 0)),
        ),
        lastActiveDay: today,
      },
    });

    const state = this.toState(updated);
    if (bonusGold) {
      state.milestoneReached = current;
      state.bonusGold = bonusGold;
    }
    return state;
  }

  /** Buy one streak freeze with gold, up to the cap of the player's plan. */
  async buyFreeze(
    characterId: string,
    userId: string,
  ): Promise<{ freezeCount: number; goldBalance: number }> {
    const cap = await this.freezeCap(userId);
    return this.prisma.$transaction(async (tx) => {
      const goldBalance = await this.characters.spendGold(tx, {
        characterId,
        amount: FREEZE_PRICE,
        reason: LedgerReason.SHOP_PURCHASE,
        refId: 'streak_freeze',
      });
      const freezeCount = await this.addFreeze(tx, characterId, cap);
      return { freezeCount, goldBalance };
    });
  }

  async freezeCap(userId: string): Promise<number> {
    return (await this.subscriptions.isPremium(userId))
      ? FREEZE_CAP_PREMIUM
      : FREEZE_CAP_FREE;
  }

  /** Add one freeze; the caller must already hold the character lock. */
  async addFreeze(
    tx: Prisma.TransactionClient,
    characterId: string,
    cap: number,
  ): Promise<number> {
    const streak = await tx.streak.upsert({
      where: { characterId },
      update: { freezeCount: { increment: 1 } },
      create: { characterId, freezeCount: 1 },
    });
    if (streak.freezeCount > cap) {
      throw new ConflictException(`You can hold at most ${cap} streak freezes`);
    }
    return streak.freezeCount;
  }

  private missedDays(last: string | null, today: string): number {
    return last ? Math.max(0, daysBetween(last, today) - 1) : 0;
  }

  private toState(s: Streak): StreakState {
    return {
      current: s.current,
      longest: s.longest,
      freezeCount: s.freezeCount,
      lastActiveDay: s.lastActiveDay,
    };
  }
}
