import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  LedgerReason,
  Prisma,
  PvpChallenge,
  PvpMetric,
  PvpStatus,
} from '@prisma/client';
import { lockCharacter } from '../../../infra/prisma/locks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { LockService } from '../../../infra/redis/lock.service';
import { CharacterService } from '../../character/application/character.service';
import { CreatePvpChallengeDto } from './dto/pvp.dto';

type Tx = Prisma.TransactionClient;

const DUEL_MS = 7 * 86400000;
/** An unanswered challenge lapses after this. */
const PENDING_MS = 3 * 86400000;
const MAX_OPEN_CHALLENGES = 10;
/** Flat reward granted to the winner when a duel is finalized. */
const PVP_WIN_XP = 200;
const PVP_WIN_GOLD = 100;

const OPEN: PvpStatus[] = [PvpStatus.PENDING, PvpStatus.ACTIVE];
const NAMES = {
  challenger: { select: { name: true } },
  opponent: { select: { name: true } },
} as const;

type ChallengeWithNames = PvpChallenge & {
  challenger: { name: string };
  opponent: { name: string };
};

/**
 * 1-v-1 duels: a challenger picks an opponent and a metric; whoever collects
 * more of it within 7 days of acceptance wins. Progress comes from completed
 * quests; a scheduled job closes duels whose window has ended.
 */
@Injectable()
export class PvpService {
  private readonly logger = new Logger(PvpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly characters: CharacterService,
    private readonly locks: LockService,
  ) {}

  /** Send a challenge. It lapses if not accepted within 3 days. */
  async create(challengerId: string, dto: CreatePvpChallengeDto) {
    const { opponentId, metric } = dto;
    if (opponentId === challengerId) {
      throw new BadRequestException('Cannot challenge yourself');
    }
    const challenge = await this.prisma.$transaction(async (tx) => {
      // Both players are locked, so parallel challenges can't slip past.
      const pair = [challengerId, opponentId].sort();
      for (const id of pair) {
        if (!(await lockCharacter(tx, id))) {
          throw new NotFoundException('Opponent not found');
        }
      }
      const now = new Date();
      const open = { status: { in: OPEN }, endAt: { gt: now } };
      const duplicate = await tx.pvpChallenge.count({
        where: {
          ...open,
          metric,
          challengerId: { in: pair },
          opponentId: { in: pair },
        },
      });
      if (duplicate) {
        throw new ConflictException('You already have an open duel like this');
      }
      const mine = await tx.pvpChallenge.count({
        where: { ...open, challengerId },
      });
      if (mine >= MAX_OPEN_CHALLENGES) {
        throw new ConflictException('Too many open challenges');
      }
      return tx.pvpChallenge.create({
        data: {
          challengerId,
          opponentId,
          metric,
          status: PvpStatus.PENDING,
          startAt: now,
          endAt: new Date(now.getTime() + PENDING_MS),
        },
        include: NAMES,
      });
    });
    return this.toDto(challenge, challengerId);
  }

  /** The opponent accepts: the 7-day window starts now. */
  async accept(characterId: string, id: string) {
    const challenge = await this.participantView(characterId, id);
    if (challenge.opponentId !== characterId) {
      throw new ForbiddenException(
        'Only the opponent can accept this challenge',
      );
    }
    const now = new Date();
    await this.transition(id, PvpStatus.PENDING, now, {
      status: PvpStatus.ACTIVE,
      startAt: now,
      endAt: new Date(now.getTime() + DUEL_MS),
    });
    return this.standings(characterId, id);
  }

  /** The opponent declines, or the challenger withdraws, a pending duel. */
  async decline(characterId: string, id: string) {
    await this.participantView(characterId, id);
    await this.transition(id, PvpStatus.PENDING, new Date(), {
      status: PvpStatus.CANCELLED,
    });
    return this.standings(characterId, id);
  }

  /** Change the status only if it is still what the caller saw. */
  private async transition(
    id: string,
    from: PvpStatus,
    now: Date,
    data: Prisma.PvpChallengeUpdateManyMutationInput,
  ): Promise<void> {
    const { count } = await this.prisma.pvpChallenge.updateMany({
      where: { id, status: from, endAt: { gt: now } },
      data,
    });
    if (count === 0) {
      throw new BadRequestException('Challenge is no longer pending');
    }
  }

  /** Challenges the character is involved in, newest first. */
  async listMine(characterId: string) {
    const challenges = await this.prisma.pvpChallenge.findMany({
      where: {
        OR: [{ challengerId: characterId }, { opponentId: characterId }],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: NAMES,
    });
    return challenges.map((c) => this.toDto(c, characterId));
  }

  /** One duel, visible to its two participants only. */
  async standings(characterId: string, id: string) {
    return this.toDto(await this.participantView(characterId, id), characterId);
  }

  private async participantView(characterId: string, id: string) {
    const challenge = await this.prisma.pvpChallenge.findUnique({
      where: { id },
      include: NAMES,
    });
    if (
      !challenge ||
      (challenge.challengerId !== characterId &&
        challenge.opponentId !== characterId)
    ) {
      throw new NotFoundException('Challenge not found');
    }
    return challenge;
  }

  /**
   * Add the character's progress to their running duels, inside the caller's
   * transaction.
   */
  async recordProgress(
    tx: Tx,
    characterId: string,
    amounts: Partial<Record<PvpMetric, number>>,
  ): Promise<void> {
    const now = new Date();
    const active = await tx.pvpChallenge.findMany({
      where: {
        status: PvpStatus.ACTIVE,
        startAt: { lte: now },
        endAt: { gt: now },
        OR: [{ challengerId: characterId }, { opponentId: characterId }],
      },
      orderBy: { id: 'asc' }, // consistent lock order between players
    });
    for (const duel of active) {
      const amount = amounts[duel.metric] ?? 0;
      if (amount <= 0) continue;
      await tx.pvpChallenge.updateMany({
        where: { id: duel.id, status: PvpStatus.ACTIVE },
        data:
          duel.challengerId === characterId
            ? { challengerScore: { increment: amount } }
            : { opponentScore: { increment: amount } },
      });
    }
  }

  /**
   * Close a duel whose window has ended: stamp the winner (none on a draw) and
   * pay the reward, in one transaction. Later calls change nothing.
   */
  async finalize(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "pvp_challenges" WHERE "id" = ${id} FOR UPDATE`;
      const duel = await tx.pvpChallenge.findUnique({ where: { id } });
      if (!duel || duel.status !== PvpStatus.ACTIVE) return;
      if (duel.endAt > new Date()) return;

      const winnerId = this.decideWinner(duel);
      await tx.pvpChallenge.update({
        where: { id },
        data: { status: PvpStatus.FINISHED, winnerId },
      });
      if (winnerId) {
        await this.characters.awardRewards(
          {
            characterId: winnerId,
            xp: PVP_WIN_XP,
            gold: PVP_WIN_GOLD,
            reason: LedgerReason.PVP_REWARD,
            refId: duel.id,
          },
          tx,
        );
      }
    });
  }

  /** Close finished duels and drop challenges nobody answered. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async finalizeDueChallenges(): Promise<void> {
    // One replica is enough; finalize() itself is safe to run twice.
    await this.locks.withLock('pvp:finalize', 9 * 60 * 1000, async () => {
      const now = new Date();
      await this.prisma.pvpChallenge.updateMany({
        where: { status: PvpStatus.PENDING, endAt: { lte: now } },
        data: { status: PvpStatus.CANCELLED },
      });
      const due = await this.prisma.pvpChallenge.findMany({
        where: { status: PvpStatus.ACTIVE, endAt: { lte: now } },
        select: { id: true },
        take: 500,
      });
      for (const { id } of due) {
        await this.finalize(id).catch((err) =>
          this.logger.warn(`Failed to finalize ${id}: ${String(err)}`),
        );
      }
      if (due.length) {
        this.logger.log(`Finalized ${due.length} due PvP challenge(s)`);
      }
    });
  }

  private decideWinner(c: PvpChallenge): string | null {
    if (c.challengerScore === c.opponentScore) return null;
    return c.challengerScore > c.opponentScore ? c.challengerId : c.opponentId;
  }

  /** The duel as `characterId` sees it. */
  private toDto(c: ChallengeWithNames, characterId: string) {
    const isChallenger = c.challengerId === characterId;
    return {
      id: c.id,
      metric: c.metric,
      status: c.status,
      startAt: c.startAt,
      endAt: c.endAt,
      createdAt: c.createdAt,
      challengerId: c.challengerId,
      opponentId: c.opponentId,
      challengerScore: c.challengerScore,
      opponentScore: c.opponentScore,
      winnerId: c.winnerId,
      isChallenger,
      /** Name of the other player, whichever side the viewer is on. */
      opponentName: isChallenger ? c.opponent.name : c.challenger.name,
    };
  }
}
