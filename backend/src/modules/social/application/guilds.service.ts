import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  Guild,
  GuildMember,
  GuildMission,
  GuildRole,
  LedgerReason,
  Prisma,
  PvpMetric,
} from '@prisma/client';
import { randomInt } from 'crypto';
import { paginate } from '../../../common/dto/pagination.dto';
import { isUniqueViolation } from '../../../common/errors/prisma-errors';
import { isoWeekKey, dayKey } from '../../../common/utils/period';
import { lockGuild } from '../../../infra/prisma/locks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { LockService } from '../../../infra/redis/lock.service';
import { CharacterService } from '../../character/application/character.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { missionGold } from '../domain/metrics';
import {
  CreateGuildDto,
  CreateGuildMissionDto,
  GuildListQueryDto,
  GuildMessageDto,
} from './dto/guild.dto';

type Tx = Prisma.TransactionClient;

const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;
const LEADERBOARD_SIZE = 10;
const MAX_MEMBERS = 50;
const MAX_ACTIVE_MISSIONS = 3;
const MAX_MISSION_DAYS = 30;
// No 0/O or 1/I/L: codes are read aloud and typed by hand.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const MEMBER_CHARACTER = {
  character: { select: { id: true, name: true, level: true, avatarKey: true } },
} as const;

/**
 * Guilds are cooperative clans: characters join a single guild, chat, climb the
 * weekly XP leaderboard and take on shared missions. Membership is enforced
 * one-per-character by the unique `GuildMember.characterId` index. What happens
 * inside a guild is visible to its members only.
 */
@Injectable()
export class GuildsService {
  private readonly logger = new Logger(GuildsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly characters: CharacterService,
    private readonly locks: LockService,
  ) {}

  // ── Discovery & membership ──────────────────────────────

  /** Create a guild; the creator is enrolled as its LEADER. */
  async create(characterId: string, dto: CreateGuildDto) {
    await this.assertNoGuild(characterId);
    let guild: Guild;
    try {
      guild = await this.prisma.$transaction(async (tx) => {
        const created = await tx.guild.create({
          data: {
            name: dto.name,
            tag: dto.tag.toUpperCase(),
            description: dto.description,
            isPublic: dto.isPublic ?? true,
            inviteCode: this.newInviteCode(),
          },
        });
        await tx.guildMember.create({
          data: { guildId: created.id, characterId, role: GuildRole.LEADER },
        });
        return created;
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        // Either the name/tag is taken or a parallel request joined a guild.
        await this.assertNoGuild(characterId);
        throw new ConflictException('Guild name or tag is already taken');
      }
      throw e;
    }
    this.realtime.joinGuildRoom(characterId, guild.id);
    return this.serialize(guild, true);
  }

  /** Public guilds, for choosing one to join. */
  async listPublic(query: GuildListQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.GuildWhereInput = {
      isPublic: true,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { tag: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [guilds, total] = await Promise.all([
      this.prisma.guild.findMany({
        where,
        orderBy: [{ xp: 'desc' }, { id: 'asc' }],
        skip: query.skip,
        take: query.limit,
        include: { _count: { select: { members: true } } },
      }),
      this.prisma.guild.count({ where }),
    ]);
    return paginate(
      guilds.map(({ _count, ...g }) => ({
        ...this.serialize(g, false),
        memberCount: _count.members,
      })),
      total,
      query,
    );
  }

  /** The caller's guild with members and missions, or null. */
  async mine(characterId: string) {
    const member = await this.prisma.guildMember.findUnique({
      where: { characterId },
      select: { guildId: true },
    });
    return member ? this.get(characterId, member.guildId) : null;
  }

  /** Full details for members; outsiders see only the card of public guilds. */
  async get(characterId: string, id: string) {
    const guild = await this.prisma.guild.findUnique({
      where: { id },
      include: {
        members: {
          include: MEMBER_CHARACTER,
          orderBy: [{ weeklyXp: 'desc' }, { joinedAt: 'asc' }],
        },
        missions: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!guild) throw new NotFoundException('Guild not found');

    const { members, missions, ...card } = guild;
    const me = members.find((m) => m.characterId === characterId);
    if (!me && !guild.isPublic) throw new NotFoundException('Guild not found');
    const summary = {
      ...this.serialize(card, Boolean(me)),
      memberCount: members.length,
    };
    if (!me) return summary;
    return {
      ...summary,
      myRole: me.role,
      members,
      missions: missions.map((m) => this.missionDto(m, members.length)),
    };
  }

  /** Join a guild. Private ones ask for their invite code. */
  async join(characterId: string, guildId: string, inviteCode?: string) {
    const guild = await this.prisma.guild.findUnique({
      where: { id: guildId },
    });
    if (!guild) throw new NotFoundException('Guild not found');
    if (
      !guild.isPublic &&
      (!guild.inviteCode || guild.inviteCode !== inviteCode?.toUpperCase())
    ) {
      throw new ForbiddenException('This guild is joined by invitation');
    }
    return this.enroll(characterId, guildId);
  }

  async joinByCode(characterId: string, inviteCode: string) {
    const guild = await this.prisma.guild.findUnique({
      where: { inviteCode: inviteCode.trim().toUpperCase() },
    });
    if (!guild) throw new NotFoundException('Invite code not found');
    return this.enroll(characterId, guild.id);
  }

  private async enroll(
    characterId: string,
    guildId: string,
  ): Promise<GuildMember> {
    await this.assertNoGuild(characterId);
    try {
      const member = await this.prisma.$transaction(async (tx) => {
        await lockGuild(tx, guildId);
        const size = await tx.guildMember.count({ where: { guildId } });
        // The last member may have left (and dissolved it) in the meantime.
        if (size === 0) throw new NotFoundException('Guild not found');
        if (size >= MAX_MEMBERS) throw new ConflictException('Guild is full');
        return tx.guildMember.create({
          data: { guildId, characterId, role: GuildRole.MEMBER },
        });
      });
      this.realtime.joinGuildRoom(characterId, guildId);
      return member;
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new BadRequestException('Already a member of a guild');
      }
      throw e;
    }
  }

  async leave(characterId: string, guildId: string) {
    await this.prisma.$transaction((tx) =>
      this.removeMember(tx, characterId, guildId),
    );
    this.realtime.leaveGuildRoom(characterId, guildId);
    return { success: true };
  }

  /**
   * Leave whatever guild the character is in, as part of a larger transaction
   * (account deletion).
   */
  async leaveAny(tx: Tx, characterId: string): Promise<void> {
    const member = await tx.guildMember.findUnique({ where: { characterId } });
    if (member) await this.removeMember(tx, characterId, member.guildId);
  }

  /**
   * A departing leader hands over to the most senior officer, or else member;
   * a guild without members is dissolved.
   */
  private async removeMember(
    tx: Tx,
    characterId: string,
    guildId: string,
  ): Promise<void> {
    await lockGuild(tx, guildId);
    const member = await tx.guildMember.findUnique({ where: { characterId } });
    if (!member || member.guildId !== guildId) {
      throw new NotFoundException('Not a member of this guild');
    }
    await tx.guildMember.delete({ where: { characterId } });

    const rest = await tx.guildMember.findMany({
      where: { guildId },
      orderBy: { joinedAt: 'asc' },
    });
    if (rest.length === 0) {
      await tx.guild.delete({ where: { id: guildId } });
      return;
    }
    if (member.role === GuildRole.LEADER) {
      const heir = rest.find((m) => m.role === GuildRole.OFFICER) ?? rest[0];
      await tx.guildMember.update({
        where: { id: heir.id },
        data: { role: GuildRole.LEADER },
      });
    }
  }

  // ── Leaderboard & chat ──────────────────────────────────

  /** Members ranked by XP earned since Monday, 00:00 UTC. */
  async leaderboard(characterId: string, guildId: string) {
    await this.assertMember(characterId, guildId);
    return this.standings(guildId, MAX_MEMBERS);
  }

  private standings(guildId: string, take: number) {
    return this.prisma.guildMember.findMany({
      where: { guildId },
      orderBy: [{ weeklyXp: 'desc' }, { joinedAt: 'asc' }],
      take,
      include: MEMBER_CHARACTER,
    });
  }

  async messages(characterId: string, guildId: string, take = 50) {
    await this.assertMember(characterId, guildId);
    const messages = await this.prisma.guildMessage.findMany({
      where: { guildId },
      orderBy: { createdAt: 'desc' },
      take,
      include: { character: { select: { name: true } } },
    });
    return messages
      .reverse() // chronological for the client
      .map(({ character, ...m }) => ({ ...m, authorName: character.name }));
  }

  async postMessage(
    characterId: string,
    guildId: string,
    dto: GuildMessageDto,
  ) {
    await this.assertMember(characterId, guildId);
    const { character, ...message } = await this.prisma.guildMessage.create({
      data: { guildId, characterId, body: dto.body },
      include: { character: { select: { name: true } } },
    });
    const result = { ...message, authorName: character.name };
    // Fan the message out to everyone currently in the guild room.
    this.realtime.emitGuildMessage(guildId, {
      ...result,
      createdAt: message.createdAt.toISOString(),
    });
    return result;
  }

  /** Push the refreshed top of the leaderboard to the guild room. */
  async broadcastLeaderboard(guildId: string): Promise<void> {
    const top = await this.standings(guildId, LEADERBOARD_SIZE);
    this.realtime.emitLeaderboardUpdate(guildId, {
      guildId,
      standings: top.map((m, i) => ({
        rank: i + 1,
        characterId: m.characterId,
        name: m.character.name,
        level: m.character.level,
        weeklyXp: m.weeklyXp,
      })),
    });
  }

  /** Weekly XP starts over every Monday. */
  @Cron('0 0 * * 1', { timeZone: 'UTC' })
  async resetWeeklyXp(): Promise<void> {
    // Not released early: the key itself marks this week as done.
    const week = isoWeekKey(dayKey());
    if (await this.locks.acquire(`guilds:weekly-reset:${week}`, DAY_MS)) {
      const { count } = await this.prisma.guildMember.updateMany({
        where: { weeklyXp: { gt: 0 } },
        data: { weeklyXp: 0 },
      });
      this.logger.log(`Weekly leaderboard reset for ${count} member(s)`);
    }
  }

  // ── Missions ────────────────────────────────────────────

  /**
   * Credit one completed quest to the character's guild: weekly XP, guild XP
   * and missions. Runs inside the caller's transaction. Returns the guild id,
   * or null for characters without a guild.
   */
  async recordCompletion(
    tx: Tx,
    characterId: string,
    xp: number,
  ): Promise<string | null> {
    const member = await tx.guildMember.findUnique({
      where: { characterId },
      select: { guildId: true },
    });
    if (!member) return null;
    const { guildId } = member;
    await lockGuild(tx, guildId);

    // updateMany: the member may have left while we waited for the lock.
    const credited = await tx.guildMember.updateMany({
      where: { characterId, guildId },
      data: { weeklyXp: { increment: xp } },
    });
    if (credited.count === 0) return null;
    await tx.guild.update({
      where: { id: guildId },
      data: { xp: { increment: BigInt(xp) } },
    });
    await this.advanceMissions(tx, guildId, PvpMetric.XP, xp);
    await this.advanceMissions(tx, guildId, PvpMetric.QUESTS_COMPLETED, 1);
    return guildId;
  }

  /**
   * Advance the guild's open missions of a metric; the caller holds the guild
   * lock. A mission that reaches its target closes and pays every member.
   */
  private async advanceMissions(
    tx: Tx,
    guildId: string,
    metric: PvpMetric,
    amount: number,
  ): Promise<void> {
    const now = new Date();
    const missions = await tx.guildMission.findMany({
      where: { guildId, metric, completedAt: null, expiresAt: { gt: now } },
      orderBy: { id: 'asc' },
    });
    for (const mission of missions) {
      const reached = mission.currentValue + amount >= mission.targetValue;
      await tx.guildMission.update({
        where: { id: mission.id },
        data: {
          currentValue: { increment: amount },
          completedAt: reached ? now : null,
        },
      });
      if (reached) await this.payMission(tx, mission);
    }
  }

  private async payMission(tx: Tx, mission: GuildMission): Promise<void> {
    // Ascending ids: the project-wide order of character locks.
    const members = await tx.guildMember.findMany({
      where: { guildId: mission.guildId },
      orderBy: { characterId: 'asc' },
      select: { characterId: true },
    });
    const gold = missionGold(
      mission.metric,
      mission.targetValue,
      members.length,
    );
    if (gold <= 0) return;
    for (const { characterId } of members) {
      await this.characters.awardRewards(
        {
          characterId,
          xp: 0,
          gold,
          reason: LedgerReason.GUILD_MISSION,
          refId: mission.id,
        },
        tx,
      );
    }
  }

  async listMissions(characterId: string, guildId: string) {
    await this.assertMember(characterId, guildId);
    const [missions, members] = await Promise.all([
      this.prisma.guildMission.findMany({
        where: { guildId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.guildMember.count({ where: { guildId } }),
    ]);
    return missions.map((m) => this.missionDto(m, members));
  }

  /** Only the guild LEADER may create missions. */
  async createMission(
    characterId: string,
    guildId: string,
    dto: CreateGuildMissionDto,
  ) {
    const member = await this.assertMember(characterId, guildId);
    if (member.role !== GuildRole.LEADER) {
      throw new ForbiddenException('Only the guild leader can create missions');
    }
    const now = Date.now();
    const expiresAt = dto.expiresAt
      ? new Date(dto.expiresAt)
      : new Date(now + WEEK_MS);
    if (
      expiresAt.getTime() <= now ||
      expiresAt.getTime() > now + MAX_MISSION_DAYS * DAY_MS
    ) {
      throw new BadRequestException(
        `expiresAt must be within the next ${MAX_MISSION_DAYS} days`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await lockGuild(tx, guildId);
      const active = await tx.guildMission.count({
        where: { guildId, completedAt: null, expiresAt: { gt: new Date() } },
      });
      if (active >= MAX_ACTIVE_MISSIONS) {
        throw new ConflictException(
          `A guild can run ${MAX_ACTIVE_MISSIONS} missions at a time`,
        );
      }
      const metric = dto.metric ?? PvpMetric.XP;
      const members = await tx.guildMember.count({ where: { guildId } });
      const mission = await tx.guildMission.create({
        data: {
          guildId,
          title: dto.title,
          targetValue: dto.targetValue,
          metric,
          rewardGold: missionGold(metric, dto.targetValue, members),
          expiresAt,
        },
      });
      return this.missionDto(mission, members);
    });
  }

  // ── Helpers ─────────────────────────────────────────────

  private async assertNoGuild(characterId: string): Promise<void> {
    const existing = await this.prisma.guildMember.findUnique({
      where: { characterId },
    });
    if (existing) throw new BadRequestException('Already a member of a guild');
  }

  private async assertMember(characterId: string, guildId: string) {
    const member = await this.prisma.guildMember.findUnique({
      where: { characterId },
    });
    if (!member || member.guildId !== guildId) {
      throw new ForbiddenException('Not a member of this guild');
    }
    return member;
  }

  /** `rewardGold` is per member, at the current size of the guild. */
  private missionDto(mission: GuildMission, members: number) {
    return {
      ...mission,
      rewardGold: missionGold(mission.metric, mission.targetValue, members),
    };
  }

  private newInviteCode(): string {
    return Array.from(
      { length: 8 },
      () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
    ).join('');
  }

  /** BigInt `xp` isn't JSON-serialisable; the code is for members only. */
  private serialize(guild: Guild, isMember: boolean) {
    const { inviteCode, ...rest } = guild;
    return {
      ...rest,
      xp: guild.xp.toString(),
      ...(isMember ? { inviteCode } : {}),
    };
  }
}
