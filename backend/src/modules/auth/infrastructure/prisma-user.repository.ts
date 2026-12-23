import { Injectable } from '@nestjs/common';
import { AuthProvider } from '@prisma/client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  AccountUser,
  CreateUserData,
  ExternalIdentity,
  UserRepository,
} from '../domain/user.repository';

const include = { character: { select: { id: true } } } as const;

@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<AccountUser | null> {
    return this.prisma.user.findUnique({ where: { id }, include });
  }

  findByEmail(email: string): Promise<AccountUser | null> {
    return this.prisma.user.findUnique({ where: { email }, include });
  }

  async findByIdentity(
    identity: ExternalIdentity,
  ): Promise<AccountUser | null> {
    const found = await this.prisma.userIdentity.findUnique({
      where: { provider_providerId: identity },
      select: { user: { include } },
    });
    return found?.user ?? null;
  }

  create({ identity, ...data }: CreateUserData): Promise<AccountUser> {
    return this.prisma.user.create({
      data: {
        ...data,
        provider: identity?.provider ?? AuthProvider.EMAIL,
        providerId: identity?.providerId,
        identities: identity ? { create: identity } : undefined,
      },
      include,
    });
  }

  /**
   * If nobody had confirmed the address before, whoever registered it may not
   * own it: the old password and sessions are dropped with the link.
   */
  async linkIdentity(
    user: AccountUser,
    identity: ExternalIdentity,
  ): Promise<AccountUser> {
    return this.prisma.$transaction(async (tx) => {
      await tx.userIdentity.create({ data: { userId: user.id, ...identity } });
      if (!user.emailVerified) {
        await tx.refreshToken.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return tx.user.update({
        where: { id: user.id },
        data: user.emailVerified
          ? {}
          : { emailVerified: true, passwordHash: null },
        include,
      });
    });
  }

  async markLoggedIn(id: string): Promise<void> {
    await this.prisma.user.update({
      where: { id },
      data: { lastLoginAt: new Date() },
    });
  }
}
