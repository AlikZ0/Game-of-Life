import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Difficulty,
  LedgerReason,
  Prisma,
  Quest,
  QuestCadence,
} from '@prisma/client';
import { CharacterRef } from '../../../common/decorators/current-user.decorator';
import { isUniqueViolation } from '../../../common/errors/prisma-errors';
import { dayKey, periodKeyFor } from '../../../common/utils/period';
import { lockCharacter } from '../../../infra/prisma/locks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { BossesService } from '../../bosses/application/bosses.service';
import { CharacterService } from '../../character/application/character.service';
import { currentEnergy } from '../../gamification/domain/energy';
import {
  computeReward,
  streakMultiplier,
} from '../../gamification/domain/rewards';
import { ProgressionService } from '../../progression/application/progression.service';
import { StreaksService } from '../../streaks/application/streaks.service';
import { QUEST_REPOSITORY, QuestRepository } from '../domain/quest.repository';
import { daysOfWeek, isDueOn } from '../domain/repeat-rule';
import {
  CreateQuestDto,
  QuestCompletionResultDto,
  QuestResponseDto,
  UpdateQuestDto,
} from './dto/quest.dto';

const MAX_ACTIVE_QUESTS = 200;

@Injectable()
export class QuestsService {
  constructor(
    @Inject(QUEST_REPOSITORY) private readonly quests: QuestRepository,
    private readonly prisma: PrismaService,
    private readonly characters: CharacterService,
    private readonly bosses: BossesService,
    private readonly streaks: StreaksService,
    private readonly progression: ProgressionService,
  ) {}

  async create(
    me: CharacterRef,
    dto: CreateQuestDto,
  ): Promise<QuestResponseDto> {
    if (dto.bossId) await this.bosses.assertAttackable(me.id, dto.bossId);
    if ((await this.quests.countActive(me.id)) >= MAX_ACTIVE_QUESTS) {
      throw new BadRequestException('Too many active quests');
    }
    const quest = await this.quests.create({
      characterId: me.id,
      title: dto.title,
      description: dto.description,
      cadence: dto.cadence ?? QuestCadence.DAILY,
      difficulty: dto.difficulty ?? Difficulty.MEDIUM,
      skillKey: dto.skillKey,
      bossId: dto.bossId,
      repeatRule: this.ruleJson(dto.repeatRule),
    });
    return this.toDto(quest, false, me.timezone);
  }

  async list(
    me: CharacterRef,
    cadence?: QuestCadence,
  ): Promise<QuestResponseDto[]> {
    const quests = await this.quests.findMany({
      characterId: me.id,
      cadence,
    });
    const done = await this.quests.completedIds(quests, me.timezone);
    return quests.map((q) => this.toDto(q, done.has(q.id), me.timezone));
  }

  async update(
    me: CharacterRef,
    id: string,
    dto: UpdateQuestDto,
  ): Promise<QuestResponseDto> {
    await this.ownQuest(me.id, id);
    if (dto.bossId) await this.bosses.assertAttackable(me.id, dto.bossId);
    const quest = await this.quests.update(id, {
      // null is meaningful only for the fields that can be cleared
      title: dto.title ?? undefined,
      description: dto.description,
      cadence: dto.cadence ?? undefined,
      difficulty: dto.difficulty ?? undefined,
      skillKey: dto.skillKey,
      bossId: dto.bossId,
      repeatRule: this.ruleJson(dto.repeatRule),
    });
    const done = await this.quests.completedIds([quest], me.timezone);
    return this.toDto(quest, done.has(quest.id), me.timezone);
  }

  async remove(me: CharacterRef, id: string): Promise<void> {
    await this.ownQuest(me.id, id);
    await this.quests.softDelete(id);
  }

  /**
   * Complete a quest for the current period. This is the game's core loop:
   *   lock the character → advance the streak → compute rewards
   *   (cadence × difficulty × streak × energy) → record the completion → award
   *   XP / gold / skill XP → damage a linked boss → queue guild, PvP and
   *   Battle Pass progress.
   *
   * All of it is one transaction: either everything is applied or nothing.
   * Notifications go out after the commit.
   */
  async complete(
    me: CharacterRef,
    id: string,
  ): Promise<QuestCompletionResultDto> {
    const now = new Date();
    const { result, eventId } = await this.prisma.$transaction((tx) =>
      this.completeInTx(tx, me, id, now),
    );
    await this.progression.settle(eventId, {
      characterId: me.id,
      newLevel: result.newLevel,
      levelsGained: result.levelsGained,
      defeatedBossId: result.defeatedBossId,
    });
    const { defeatedBossId, ...response } = result;
    return {
      ...response,
      bossDefeated:
        response.bossDamage === undefined ? undefined : Boolean(defeatedBossId),
    };
  }

  private async completeInTx(
    tx: Prisma.TransactionClient,
    me: CharacterRef,
    id: string,
    now: Date,
  ) {
    const character = await lockCharacter(tx, me.id);
    const quest = await tx.quest.findUnique({ where: { id } });
    if (!character || !quest || quest.characterId !== me.id) {
      throw new NotFoundException('Quest not found');
    }
    if (quest.status !== 'ACTIVE') {
      throw new ConflictException('Quest is not active');
    }
    if (!isDueOn(quest, dayKey(now, character.timezone))) {
      throw new ConflictException('Quest is not scheduled for today');
    }

    // Advance the streak first so the multiplier reflects today's activity.
    const streak = await this.streaks.registerActivity(
      me.id,
      character.timezone,
      tx,
      now,
    );
    const reward = computeReward({
      cadence: quest.cadence,
      difficulty: quest.difficulty,
      streakMultiplier: streakMultiplier(streak.current),
      availableEnergy: currentEnergy(character, now),
    });

    // The unique (questId, periodKey) index rejects a second completion within
    // the same period; the exception rolls back everything above.
    try {
      await tx.questCompletion.create({
        data: {
          questId: quest.id,
          characterId: me.id,
          completedAt: now,
          periodKey: periodKeyFor(quest.cadence, now, character.timezone),
          xpAwarded: reward.xp,
          goldAwarded: reward.gold,
        },
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException('Quest already completed this period');
      }
      throw e;
    }
    if (quest.cadence === QuestCadence.ONE_OFF) {
      await tx.quest.update({
        where: { id: quest.id },
        data: { status: 'COMPLETED' },
      });
    }

    const awards = [
      await this.characters.awardRewards(
        {
          characterId: me.id,
          xp: reward.xp,
          gold: reward.gold,
          energyCost: reward.energyCost,
          skillKey: quest.skillKey,
          reason: LedgerReason.QUEST_REWARD,
          refId: quest.id,
        },
        tx,
      ),
    ];
    if (streak.bonusGold) {
      awards.push(
        await this.characters.awardRewards(
          {
            characterId: me.id,
            xp: 0,
            gold: streak.bonusGold,
            reason: LedgerReason.STREAK_MILESTONE,
            refId: `streak:${streak.milestoneReached}`,
          },
          tx,
        ),
      );
    }

    const hit = quest.bossId
      ? await this.bosses.applyDamage(tx, me.id, quest.bossId, reward.damage)
      : null;
    if (hit?.award) awards.push(hit.award);

    const eventId = await this.progression.record(tx, {
      characterId: me.id,
      xp: reward.xp,
    });
    const last = awards[awards.length - 1];
    return {
      eventId,
      result: {
        questId: quest.id,
        xpAwarded: reward.xp,
        goldAwarded: reward.gold + (streak.bonusGold ?? 0),
        levelsGained: awards.reduce((sum, a) => sum + a.levelsGained, 0),
        newLevel: last.character.level,
        goldBalance: last.goldBalance,
        skillKey: quest.skillKey,
        bossDamage: hit?.damage,
        defeatedBossId: hit?.defeated ? (quest.bossId ?? undefined) : undefined,
        streak: streak.current,
        streakMilestone: streak.milestoneReached,
        fatigued: reward.fatigued,
      },
    };
  }

  private async ownQuest(characterId: string, questId: string): Promise<Quest> {
    const quest = await this.quests.findById(questId);
    if (!quest || quest.characterId !== characterId) {
      throw new NotFoundException('Quest not found');
    }
    return quest;
  }

  private ruleJson(rule: CreateQuestDto['repeatRule']) {
    if (rule === undefined) return undefined;
    if (rule === null) return Prisma.DbNull;
    return { daysOfWeek: [...rule.daysOfWeek].sort() };
  }

  private toDto(
    quest: Quest,
    completedThisPeriod: boolean,
    timezone: string,
  ): QuestResponseDto {
    const reward = computeReward(quest);
    const days = daysOfWeek(quest.repeatRule);
    return {
      id: quest.id,
      title: quest.title,
      description: quest.description,
      cadence: quest.cadence,
      difficulty: quest.difficulty,
      status: quest.status,
      xpReward: reward.xp,
      goldReward: reward.gold,
      skillKey: quest.skillKey,
      energyCost: reward.energyCost,
      damage: reward.damage,
      bossId: quest.bossId,
      repeatRule: days ? { daysOfWeek: days } : null,
      completedThisPeriod,
      dueToday: isDueOn(quest, dayKey(new Date(), timezone)),
    };
  }
}
