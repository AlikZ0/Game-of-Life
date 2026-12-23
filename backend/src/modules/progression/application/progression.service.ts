import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma, PvpMetric } from '@prisma/client';
import { Queue } from 'bullmq';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  GAMIFICATION_QUEUE,
  GamificationJob,
} from '../../gamification/gamification.constants';
import { BattlePassService } from '../../monetization/application/battle-pass.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { GuildsService } from '../../social/application/guilds.service';
import { PvpService } from '../../social/application/pvp.service';

const QUEST_COMPLETED = 'quest.completed';
const RETRY_BATCH = 50;
const MAX_BACKOFF_MS = 60 * 60 * 1000;
/** Processed events are kept this long for troubleshooting. */
const RETENTION_MS = 7 * 86400000;

export interface QuestCompletedPayload {
  characterId: string;
  xp: number;
}

/** What the player's own devices should be told right away. */
export interface CompletionOutcome {
  characterId: string;
  newLevel: number;
  levelsGained: number;
  defeatedBossId?: string;
}

/**
 * Everything a completed quest triggers beyond the player's own character:
 * guild leaderboard and missions, PvP duels, Battle Pass, live notifications
 * and the achievement check.
 *
 * The quest transaction writes an outbox event; this service applies it exactly
 * once in a transaction of its own. If that fails, the event stays in the table
 * and is retried every minute, so progress is late at worst, never lost.
 */
@Injectable()
export class ProgressionService {
  private readonly logger = new Logger(ProgressionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly guilds: GuildsService,
    private readonly pvp: PvpService,
    private readonly battlePass: BattlePassService,
    private readonly realtime: RealtimeGateway,
    @InjectQueue(GAMIFICATION_QUEUE)
    private readonly queue: Queue<GamificationJob>,
  ) {}

  /** Store the event in the caller's transaction. Returns its id. */
  async record(
    tx: Prisma.TransactionClient,
    payload: QuestCompletedPayload,
  ): Promise<string> {
    const event = await tx.outboxEvent.create({
      data: { type: QUEST_COMPLETED, payload: { ...payload } },
      select: { id: true },
    });
    return event.id;
  }

  /**
   * Called after the quest transaction has committed. Never throws: the player
   * already has the reward, and whatever fails here is retried by the cron.
   */
  async settle(eventId: string, outcome: CompletionOutcome): Promise<void> {
    if (outcome.levelsGained > 0) {
      this.realtime.emitLevelUp(outcome.characterId, {
        newLevel: outcome.newLevel,
        levelsGained: outcome.levelsGained,
      });
    }
    if (outcome.defeatedBossId) {
      this.realtime.emitBossDefeated(outcome.characterId, {
        bossId: outcome.defeatedBossId,
      });
    }
    await this.process(eventId);
  }

  /** Apply one event. Safe to call repeatedly and from several replicas. */
  async process(eventId: string): Promise<void> {
    try {
      const applied = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.$queryRaw<{ payload: unknown }[]>`
          SELECT "payload" FROM "outbox_events"
          WHERE "id" = ${eventId} AND "processed_at" IS NULL
          FOR UPDATE SKIP LOCKED`;
        if (claimed.length === 0) return null;
        const { characterId, xp } = claimed[0].payload as QuestCompletedPayload;

        let guildId: string | null = null;
        // A completion made with no energy left earns nothing, here included.
        const exists = await tx.character.count({ where: { id: characterId } });
        if (xp > 0 && exists) {
          await this.pvp.recordProgress(tx, characterId, {
            [PvpMetric.XP]: xp,
            [PvpMetric.QUESTS_COMPLETED]: 1,
          });
          guildId = await this.guilds.recordCompletion(tx, characterId, xp);
          await this.battlePass.addXp(tx, characterId, xp);
        }
        await tx.outboxEvent.update({
          where: { id: eventId },
          data: { processedAt: new Date(), attempts: { increment: 1 } },
        });
        return { characterId, guildId };
      });
      if (!applied) return;

      if (applied.guildId) {
        await this.guilds.broadcastLeaderboard(applied.guildId);
      }
      await this.enqueueAchievements(applied.characterId);
    } catch (err) {
      this.logger.error(`Event ${eventId} failed, will retry: ${String(err)}`);
      await this.scheduleRetry(eventId, err);
    }
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async retryPending(): Promise<void> {
    const now = new Date();
    const pending = await this.prisma.outboxEvent.findMany({
      where: {
        processedAt: null,
        nextAttemptAt: { lte: now },
        // Leave events of requests that are still running alone.
        createdAt: { lt: new Date(now.getTime() - 30_000) },
      },
      orderBy: { createdAt: 'asc' },
      take: RETRY_BATCH,
      select: { id: true },
    });
    for (const { id } of pending) await this.process(id);
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeProcessed(): Promise<void> {
    await this.prisma.outboxEvent.deleteMany({
      where: { processedAt: { lt: new Date(Date.now() - RETENTION_MS) } },
    });
  }

  private async scheduleRetry(eventId: string, err: unknown): Promise<void> {
    try {
      const event = await this.prisma.outboxEvent.update({
        where: { id: eventId },
        data: {
          attempts: { increment: 1 },
          lastError: String(err).slice(0, 500),
        },
        select: { attempts: true },
      });
      const backoff = Math.min(MAX_BACKOFF_MS, 60_000 * 2 ** event.attempts);
      await this.prisma.outboxEvent.update({
        where: { id: eventId },
        data: { nextAttemptAt: new Date(Date.now() + backoff) },
      });
    } catch (e) {
      this.logger.error(`Could not reschedule event ${eventId}: ${String(e)}`);
    }
  }

  /** Achievements are evaluated by the worker, off the request path. */
  private async enqueueAchievements(characterId: string): Promise<void> {
    try {
      await this.queue.add(
        'evaluate-achievements',
        { type: 'evaluate-achievements', characterId },
        {
          removeOnComplete: true,
          removeOnFail: 100,
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
        },
      );
    } catch (err) {
      // They are cumulative, so the next completion catches up.
      this.logger.warn(`Achievement check not queued: ${String(err)}`);
    }
  }
}
