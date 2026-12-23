import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Boss, Difficulty, LedgerReason, Prisma } from '@prisma/client';
import { lockCharacter } from '../../../infra/prisma/locks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  AwardResult,
  CharacterService,
} from '../../character/application/character.service';
import { bossReward, computeReward } from '../../gamification/domain/rewards';
import { completedQuestIds } from '../../quests/domain/completed-quests';
import { BossResponseDto, CreateBossDto } from './dto/boss.dto';

const MAX_ACTIVE_BOSSES = 50;

export interface DamageResult {
  damage: number;
  defeated: boolean;
  /** The defeat reward, when this hit brought the boss down. */
  award?: AwardResult;
}

export interface LinkedQuestDto {
  id: string;
  title: string;
  difficulty: Difficulty;
  damage: number;
  completedThisPeriod: boolean;
}

@Injectable()
export class BossesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly characters: CharacterService,
  ) {}

  async create(
    characterId: string,
    dto: CreateBossDto,
  ): Promise<BossResponseDto> {
    const active = await this.prisma.boss.count({
      where: { characterId, status: 'ACTIVE' },
    });
    if (active >= MAX_ACTIVE_BOSSES) {
      throw new BadRequestException('Too many active bosses');
    }
    const reward = bossReward(dto.maxHp);
    const boss = await this.prisma.boss.create({
      data: {
        characterId,
        name: dto.name,
        description: dto.description,
        maxHp: dto.maxHp,
        currentHp: dto.maxHp,
        rewardXp: reward.xp,
        rewardGold: reward.gold,
        deadline: dto.deadline ? new Date(dto.deadline) : null,
      },
    });
    return this.toDto(boss, 0);
  }

  async list(characterId: string): Promise<BossResponseDto[]> {
    const bosses = await this.prisma.boss.findMany({
      where: { characterId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
      include: { _count: { select: { quests: true } } },
    });
    return bosses.map((b) => this.toDto(b, b._count.quests));
  }

  async get(characterId: string, id: string): Promise<BossResponseDto> {
    const boss = await this.prisma.boss.findUnique({
      where: { id },
      include: { _count: { select: { quests: true } } },
    });
    if (!boss) throw new NotFoundException('Boss not found');
    if (boss.characterId !== characterId) throw new ForbiddenException();
    return this.toDto(boss, boss._count.quests);
  }

  /**
   * The ACTIVE quests wired to a boss — the "attacking quests" the mobile boss
   * detail screen lists, each with the damage it deals and whether it's already
   * been completed this period.
   */
  async linkedQuests(
    characterId: string,
    bossId: string,
    timezone = 'UTC',
  ): Promise<LinkedQuestDto[]> {
    const boss = await this.prisma.boss.findUnique({
      where: { id: bossId },
      select: { characterId: true },
    });
    if (!boss) throw new NotFoundException('Boss not found');
    if (boss.characterId !== characterId) throw new ForbiddenException();

    const quests = await this.prisma.quest.findMany({
      where: { bossId, characterId, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });

    const done = await completedQuestIds(this.prisma, quests, timezone);
    return quests.map((q) => ({
      id: q.id,
      title: q.title,
      difficulty: q.difficulty,
      damage: computeReward(q).damage,
      completedThisPeriod: done.has(q.id),
    }));
  }

  /** A quest may only be linked to the player's own, still active boss. */
  async assertAttackable(characterId: string, bossId: string): Promise<void> {
    const boss = await this.prisma.boss.findUnique({
      where: { id: bossId },
      select: { characterId: true, status: true },
    });
    if (!boss || boss.characterId !== characterId) {
      throw new NotFoundException('Boss not found');
    }
    if (boss.status !== 'ACTIVE') {
      throw new BadRequestException('Boss is not active');
    }
  }

  /** Give up on a boss, without penalty. Its quests stay. */
  async abandon(characterId: string, id: string): Promise<BossResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      await lockCharacter(tx, characterId);
      const boss = await tx.boss.findUnique({ where: { id } });
      if (!boss || boss.characterId !== characterId) {
        throw new NotFoundException('Boss not found');
      }
      if (boss.status !== 'ACTIVE') {
        throw new ConflictException('Boss is not active');
      }
      await tx.boss.update({ where: { id }, data: { status: 'ABANDONED' } });
    });
    return this.get(characterId, id);
  }

  /**
   * Apply damage to a boss as part of the quest-completion transaction, which
   * already holds the character lock. On reaching 0 HP the boss is marked
   * defeated and its reward is granted. A boss that is gone or already beaten
   * takes no damage and doesn't get in the way of the completion.
   */
  async applyDamage(
    tx: Prisma.TransactionClient,
    characterId: string,
    bossId: string,
    damage: number,
  ): Promise<DamageResult | null> {
    const boss = await tx.boss.findUnique({ where: { id: bossId } });
    if (!boss || boss.characterId !== characterId || boss.status !== 'ACTIVE') {
      return null;
    }

    const currentHp = Math.max(0, boss.currentHp - damage);
    const defeated = currentHp === 0;
    await tx.boss.update({
      where: { id: bossId },
      data: {
        currentHp,
        status: defeated ? 'DEFEATED' : 'ACTIVE',
        defeatedAt: defeated ? new Date() : null,
      },
    });
    if (!defeated) return { damage, defeated };

    const reward = bossReward(boss.maxHp);
    const award = await this.characters.awardRewards(
      {
        characterId,
        xp: reward.xp,
        gold: reward.gold,
        reason: LedgerReason.BOSS_REWARD,
        refId: boss.id,
      },
      tx,
    );
    return { damage, defeated, award };
  }

  private toDto(
    b: Boss | (Boss & Record<string, unknown>),
    linkedQuests: number,
  ): BossResponseDto {
    const reward = bossReward(b.maxHp);
    return {
      id: b.id,
      name: b.name,
      description: b.description,
      maxHp: b.maxHp,
      currentHp: b.currentHp,
      hpFraction: b.maxHp === 0 ? 0 : b.currentHp / b.maxHp,
      status: b.status,
      rewardXp: reward.xp,
      rewardGold: reward.gold,
      deadline: b.deadline,
      linkedQuests,
    };
  }
}
