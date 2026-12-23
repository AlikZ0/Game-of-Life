import { NotFoundException } from '@nestjs/common';
import { SkillsService } from './skills.service';

/**
 * Skill read-side: the skill list (with derived level progress), a skill's XP
 * event history. Prisma is mocked.
 */
describe('SkillsService', () => {
  function build(opts: {
    skills?: Array<Record<string, unknown>>;
    skill?: Record<string, unknown> | null;
    events?: Array<{ amount: number; createdAt: Date }>;
  }) {
    const prisma = {
      skill: {
        findMany: jest.fn().mockResolvedValue(opts.skills ?? []),
        findUnique: jest.fn().mockResolvedValue(opts.skill ?? null),
      },
      skillXpEvent: {
        findMany: jest.fn().mockResolvedValue(opts.events ?? []),
      },
    };
    return { service: new SkillsService(prisma as never), prisma };
  }

  describe('list', () => {
    it('maps skills with derived xpToNext + progress and serialized totalXp', async () => {
      const { service } = build({
        skills: [
          {
            id: 's1',
            key: 'fitness',
            name: 'Fitness',
            icon: 'dumbbell',
            color: '#f00',
            level: 1,
            xp: 0,
            totalXp: 300n,
          },
        ],
      });
      const [dto] = await service.list('c1');
      expect(dto).toMatchObject({
        id: 's1',
        key: 'fitness',
        level: 1,
        xp: 0,
        xpToNext: 100, // xpForLevel(1) = 100
        progress: 0,
        totalXp: '300',
      });
    });
  });

  describe('history', () => {
    it('404s for an unknown skill', async () => {
      const { service } = build({ skill: null });
      await expect(service.history('c1', 'ghost')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns the skill key with its recent events', async () => {
      const { service, prisma } = build({
        skill: { id: 's1', key: 'fitness' },
        events: [{ amount: 20, createdAt: new Date('2026-07-20') }],
      });
      const res = await service.history('c1', 'fitness', 30);
      expect(res.skillKey).toBe('fitness');
      expect(res.events).toHaveLength(1);
      expect(prisma.skillXpEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { skillId: 's1' }, take: 30 }),
      );
    });
  });
});
