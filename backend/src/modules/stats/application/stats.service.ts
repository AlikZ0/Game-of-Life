import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { StreaksService } from '../../streaks/application/streaks.service';
import { xpByDay } from '../infrastructure/daily-xp.query';

@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly streaks: StreaksService,
  ) {}

  /** Headline dashboard: totals, completion rate, streak, skill balance. */
  async dashboard(characterId: string, timezone = 'UTC') {
    const since = new Date(Date.now() - 30 * 86400000);

    const [character, completions, activeQuests, skills, streak] =
      await Promise.all([
        this.prisma.character.findUniqueOrThrow({ where: { id: characterId } }),
        this.prisma.questCompletion.count({
          where: { characterId, completedAt: { gte: since } },
        }),
        this.prisma.quest.count({
          where: { characterId, status: 'ACTIVE' },
        }),
        this.prisma.skill.findMany({ where: { characterId } }),
        this.streaks.get(characterId, timezone),
      ]);

    return {
      level: character.level,
      totalXp: character.totalXp.toString(),
      gold: character.gold,
      questsCompleted30d: completions,
      activeQuests,
      currentStreak: streak.current,
      longestStreak: streak.longest,
      skillBalance: skills.map((s) => ({
        key: s.key,
        name: s.name,
        level: s.level,
        totalXp: s.totalXp.toString(),
      })),
    };
  }

  /** Daily XP time-series for charts over the given window. */
  xpSeries(characterId: string, days = 30, timezone = 'UTC') {
    return xpByDay(this.prisma, 'quests', characterId, days, timezone);
  }

  /**
   * Life-balance analysis: share of XP per skill, flagging neglected areas.
   * Feeds the "weak area" hints on the dashboard and the AI Coach.
   */
  async lifeBalance(characterId: string) {
    const skills = await this.prisma.skill.findMany({ where: { characterId } });
    const total = skills.reduce((sum, s) => sum + Number(s.totalXp), 0) || 1;
    return skills
      .map((s) => ({
        key: s.key,
        name: s.name,
        share: Number(s.totalXp) / total,
        neglected: Number(s.totalXp) / total < 0.05,
      }))
      .sort((a, b) => b.share - a.share);
  }
}
