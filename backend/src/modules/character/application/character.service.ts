import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Character, ItemType, LedgerReason, Prisma } from '@prisma/client';
import { isUniqueViolation } from '../../../common/errors/prisma-errors';
import { lockCharacter } from '../../../infra/prisma/locks';
import {
  currentEnergy,
  maxEnergyForLevel,
  maxHpForLevel,
} from '../../gamification/domain/energy';
import {
  applyXp,
  levelProgress,
  xpForLevel,
} from '../../gamification/domain/leveling';
import { DEFAULT_SKILLS } from '../../skills/domain/skill-catalog';
import {
  CHARACTER_REPOSITORY,
  CharacterRepository,
} from '../domain/character.repository';
import {
  CharacterResponseDto,
  CreateCharacterDto,
  UpdateCharacterDto,
} from './dto/character.dto';

export interface AwardInput {
  characterId: string;
  xp: number;
  gold: number;
  energyCost?: number;
  skillKey?: string | null;
  reason: LedgerReason;
  refId?: string;
}

export interface AwardResult {
  character: CharacterResponseDto;
  levelsGained: number;
  goldBalance: number;
}

export interface SpendInput {
  characterId: string;
  amount: number;
  reason: LedgerReason;
  refId?: string;
}

/** Zones may be switched once a day, so a day can't be replayed in another. */
const TIMEZONE_COOLDOWN_MS = 86400000;

@Injectable()
export class CharacterService {
  constructor(
    @Inject(CHARACTER_REPOSITORY)
    private readonly characters: CharacterRepository,
  ) {}

  async create(
    userId: string,
    dto: CreateCharacterDto,
  ): Promise<CharacterResponseDto> {
    const existing = await this.characters.findByUserId(userId);
    if (existing) throw new ConflictException('Character already exists');

    const create = this.characters.transaction(async (tx) => {
      const created = await tx.character.create({
        data: {
          userId,
          timezone: dto.timezone ?? 'UTC',
          name: dto.name,
          avatarKey: dto.avatarKey ?? 'default',
          characterClass: dto.characterClass,
        },
      });
      // Seed the standard skill tree + a fresh streak record.
      await tx.skill.createMany({
        data: DEFAULT_SKILLS.map((s) => ({
          characterId: created.id,
          key: s.key,
          name: s.name,
          icon: s.icon,
          color: s.color,
        })),
      });
      await tx.streak.create({ data: { characterId: created.id } });
      return created;
    });
    const character = await create.catch((e) => {
      if (isUniqueViolation(e)) {
        throw new ConflictException('Character already exists');
      }
      throw e;
    });

    return this.toDto(character);
  }

  async getByUserId(userId: string): Promise<CharacterResponseDto> {
    const character = await this.characters.findByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    return this.toDto(character);
  }

  async update(
    userId: string,
    dto: UpdateCharacterDto,
  ): Promise<CharacterResponseDto> {
    const character = await this.characters.findByUserId(userId);
    if (!character) throw new NotFoundException('Character not found');
    const updated = await this.characters.update(character.id, {
      name: dto.name ?? undefined,
      avatarKey: dto.avatarKey ?? undefined,
      activeTitle: await this.resolveTitle(character.id, dto.activeTitle),
      ...this.timezoneChange(character, dto.timezone),
    });
    return this.toDto(updated);
  }

  /** Only a title the character owns can be worn; an empty string removes it. */
  private async resolveTitle(
    characterId: string,
    title?: string,
  ): Promise<string | null | undefined> {
    if (title === undefined) return undefined;
    if (title === '') return null;
    const owned = await this.characters.ownsItem(
      characterId,
      ItemType.TITLE,
      title,
    );
    if (!owned) throw new BadRequestException('Title is not unlocked');
    return title;
  }

  private timezoneChange(
    character: Character,
    timezone?: string,
  ): Prisma.CharacterUpdateInput {
    if (!timezone || timezone === character.timezone) return {};
    const now = new Date();
    const last = character.timezoneChangedAt?.getTime() ?? 0;
    if (now.getTime() - last < TIMEZONE_COOLDOWN_MS) {
      throw new ConflictException('Time zone can be changed once a day');
    }
    return { timezone, timezoneChangedAt: now };
  }

  /**
   * Atomically apply a reward bundle to a character: character XP (+levels),
   * optional skill XP, gold (with an append-only ledger entry) and energy cost.
   * Called by the quest / boss / achievement / streak completion flows.
   *
   * Pass `tx` to make the reward part of a larger transaction.
   */
  async awardRewards(
    input: AwardInput,
    tx?: Prisma.TransactionClient,
  ): Promise<AwardResult> {
    if (input.gold < 0 || input.xp < 0) {
      throw new Error('Rewards cannot be negative; use spendGold');
    }
    return tx
      ? this.applyReward(tx, input)
      : this.characters.transaction((own) => this.applyReward(own, input));
  }

  private async applyReward(
    tx: Prisma.TransactionClient,
    input: AwardInput,
  ): Promise<AwardResult> {
    const character = await lockCharacter(tx, input.characterId);
    if (!character) throw new NotFoundException('Character not found');

    // 1) Character progression
    const now = new Date();
    const prog = applyXp(
      { level: character.level, xp: character.xp },
      input.xp,
    );
    const maxHp = maxHpForLevel(prog.level);
    const maxEnergy = maxEnergyForLevel(prog.level);
    const leveledUp = prog.levelsGained > 0;
    const energyLeft = Math.max(
      0,
      currentEnergy(character, now) - (input.energyCost ?? 0),
    );
    const gold = character.gold + input.gold;

    const updated = await tx.character.update({
      where: { id: character.id },
      data: {
        level: prog.level,
        xp: prog.xp,
        totalXp: { increment: BigInt(input.xp) },
        gold,
        maxHp,
        maxEnergy,
        // levelling up heals and refills as a reward
        hp: leveledUp ? maxHp : Math.min(character.hp, maxHp),
        energy: leveledUp ? maxEnergy : Math.min(energyLeft, maxEnergy),
        energyUpdatedAt: now,
      },
    });

    // 2) Gold ledger (append-only, running balance)
    if (input.gold !== 0) {
      await tx.goldLedgerEntry.create({
        data: {
          characterId: character.id,
          delta: input.gold,
          balance: gold,
          reason: input.reason,
          refId: input.refId,
        },
      });
    }

    // 3) Skill XP + history
    if (input.skillKey && input.xp > 0) {
      const skill = await tx.skill.findUnique({
        where: {
          characterId_key: { characterId: character.id, key: input.skillKey },
        },
      });
      if (skill) {
        const skillProg = applyXp(
          { level: skill.level, xp: skill.xp },
          input.xp,
        );
        await tx.skill.update({
          where: { id: skill.id },
          data: {
            level: skillProg.level,
            xp: skillProg.xp,
            totalXp: { increment: BigInt(input.xp) },
          },
        });
        await tx.skillXpEvent.create({
          data: {
            skillId: skill.id,
            amount: input.xp,
            source: input.refId ?? 'manual',
          },
        });
      }
    }

    return {
      character: this.toDto(updated),
      levelsGained: prog.levelsGained,
      goldBalance: gold,
    };
  }

  /**
   * Take gold from a character inside the caller's transaction, with a ledger
   * entry. Rejects when the balance is too low. Returns the new balance.
   */
  async spendGold(
    tx: Prisma.TransactionClient,
    input: SpendInput,
  ): Promise<number> {
    if (input.amount <= 0) throw new Error('Spend amount must be positive');
    const character = await lockCharacter(tx, input.characterId);
    if (!character) throw new NotFoundException('Character not found');
    if (character.gold < input.amount) {
      throw new BadRequestException('Not enough gold');
    }
    const gold = character.gold - input.amount;
    await tx.character.update({ where: { id: character.id }, data: { gold } });
    await tx.goldLedgerEntry.create({
      data: {
        characterId: character.id,
        delta: -input.amount,
        balance: gold,
        reason: input.reason,
        refId: input.refId,
      },
    });
    return gold;
  }

  private toDto(c: Character): CharacterResponseDto {
    return {
      id: c.id,
      name: c.name,
      avatarKey: c.avatarKey,
      characterClass: c.characterClass,
      level: c.level,
      xp: c.xp,
      xpToNext: xpForLevel(c.level),
      levelProgress: levelProgress({ level: c.level, xp: c.xp }),
      totalXp: c.totalXp.toString(),
      gold: c.gold,
      hp: c.hp,
      maxHp: c.maxHp,
      energy: currentEnergy(c),
      maxEnergy: c.maxEnergy,
      activeTitle: c.activeTitle,
      timezone: c.timezone,
    };
  }
}
