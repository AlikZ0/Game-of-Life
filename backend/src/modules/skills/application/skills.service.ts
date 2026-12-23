import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { levelProgress, xpForLevel } from '../../gamification/domain/leveling';

import { xpByDay } from '../../stats/infrastructure/daily-xp.query';

export interface SkillDto {
  id: string;
  key: string;
  name: string;
  icon: string;
  color: string;
  level: number;
  xp: number;
  xpToNext: number;
  progress: number;
  totalXp: string;
}

@Injectable()
export class SkillsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(characterId: string): Promise<SkillDto[]> {
    const skills = await this.prisma.skill.findMany({
      where: { characterId },
      orderBy: { totalXp: 'desc' },
    });
    return skills.map((s) => ({
      id: s.id,
      key: s.key,
      name: s.name,
      icon: s.icon,
      color: s.color,
      level: s.level,
      xp: s.xp,
      xpToNext: xpForLevel(s.level),
      progress: levelProgress({ level: s.level, xp: s.xp }),
      totalXp: s.totalXp.toString(),
    }));
  }

  /** Recent XP events for a skill — powers the history list and heatmap. */
  async history(characterId: string, skillKey: string, limit = 60) {
    const skill = await this.prisma.skill.findUnique({
      where: { characterId_key: { characterId, key: skillKey } },
    });
    if (!skill) throw new NotFoundException('Skill not found');
    const events = await this.prisma.skillXpEvent.findMany({
      where: { skillId: skill.id },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return { skillKey, events };
  }

  /**
   * Aggregates skill XP per day for the last `days` days — a GitHub-style
   * contribution heatmap of self-improvement effort.
   */
  heatmap(characterId: string, days = 84, timezone = 'UTC') {
    return xpByDay(this.prisma, 'skills', characterId, days, timezone);
  }
}
