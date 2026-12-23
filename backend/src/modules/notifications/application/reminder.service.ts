import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { localParts } from '../../../common/utils/period';
import { isDueOn } from '../../quests/domain/repeat-rule';
import { NotificationsService } from './notifications.service';

const REMINDER_HOUR = 18;
const BATCH = 200;

/**
 * Behaviour-based "smart" reminders: at 18:00 in the player's own time zone,
 * whoever still has a daily quest open today and owns a registered device gets
 * one push.
 */
@Injectable()
export class ReminderService {
  private readonly logger = new Logger(ReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // Every quarter: some zones are offset by 30 or 45 minutes. Each player is
  // claimed once a day, so repeated and parallel runs are harmless.
  @Cron('0 */15 * * * *')
  async sendDailyReminders(now: Date = new Date()): Promise<void> {
    const zones = await this.prisma.character.findMany({
      distinct: ['timezone'],
      select: { timezone: true },
    });
    let sent = 0;
    for (const { timezone } of zones) {
      const { day, hour } = localParts(now, timezone);
      if (hour === REMINDER_HOUR) sent += await this.remindZone(timezone, day);
    }
    if (sent) this.logger.log(`Sent daily reminders to ${sent} user(s)`);
  }

  private async remindZone(timezone: string, day: string): Promise<number> {
    let sent = 0;
    let cursor: string | undefined;
    for (;;) {
      const page = await this.prisma.character.findMany({
        where: {
          timezone,
          OR: [{ lastReminderDay: null }, { lastReminderDay: { not: day } }],
          user: { isActive: true, notificationTokens: { some: {} } },
          quests: {
            some: {
              status: 'ACTIVE',
              cadence: 'DAILY',
              completions: { none: { periodKey: day } },
            },
          },
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        orderBy: { id: 'asc' },
        take: BATCH,
        select: {
          id: true,
          userId: true,
          quests: {
            where: {
              status: 'ACTIVE',
              cadence: 'DAILY',
              completions: { none: { periodKey: day } },
            },
            select: { cadence: true, repeatRule: true },
          },
        },
      });
      for (const { id, userId, quests } of page) {
        if (!quests.some((q) => isDueOn(q, day))) continue;
        if (await this.remind(id, userId, day)) sent++;
      }
      if (page.length < BATCH) return sent;
      cursor = page[page.length - 1].id;
    }
  }

  /** Claim today's reminder for the player, then send it. */
  private async remind(
    characterId: string,
    userId: string,
    day: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.character.updateMany({
      where: {
        id: characterId,
        OR: [{ lastReminderDay: null }, { lastReminderDay: { not: day } }],
      },
      data: { lastReminderDay: day },
    });
    if (count === 0) return false;
    try {
      await this.notifications.send(userId, {
        title: 'Your quests are waiting ⚔️',
        body: 'You still have a daily quest to finish — keep your streak alive!',
        data: { type: 'daily_reminder' },
      });
      return true;
    } catch (err) {
      this.logger.warn(`Reminder for ${userId} failed: ${String(err)}`);
      return false;
    }
  }
}
