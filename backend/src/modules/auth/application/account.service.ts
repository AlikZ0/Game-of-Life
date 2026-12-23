import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { SubscriptionService } from '../../monetization/application/subscription.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { GuildsService } from '../../social/application/guilds.service';
import { PasswordHasher } from '../infrastructure/password.hasher';

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly subscriptions: SubscriptionService,
    private readonly guilds: GuildsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /**
   * Erase the account and everything that belongs to it. Accounts with a
   * password confirm with it. Card billing is stopped first: if that fails the
   * account stays, so nobody is charged for one that no longer exists.
   */
  async delete(userId: string, password?: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { character: { select: { id: true } } },
    });
    if (!user) throw new NotFoundException('Account not found');
    if (
      user.passwordHash &&
      !(await this.hasher.verifyOrDummy(user.passwordHash, password ?? ''))
    ) {
      throw new ForbiddenException('Wrong password');
    }
    await this.subscriptions.terminate(userId);

    await this.prisma.$transaction(async (tx) => {
      if (user.character) await this.guilds.leaveAny(tx, user.character.id);
      await tx.user.delete({ where: { id: userId } });
      // Only the opaque id is kept.
      await tx.auditLog.create({
        data: { action: 'account.deleted', entity: 'user', entityId: userId },
      });
    });
    this.realtime.disconnectUser(userId);
  }
}
