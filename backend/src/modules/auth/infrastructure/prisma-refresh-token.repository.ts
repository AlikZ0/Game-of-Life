import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RefreshToken } from '@prisma/client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  RefreshTokenRepository,
  StoreRefreshTokenData,
} from '../domain/refresh-token.repository';

@Injectable()
export class PrismaRefreshTokenRepository implements RefreshTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  async store(data: StoreRefreshTokenData): Promise<void> {
    await this.prisma.refreshToken.create({ data });
  }

  findByHash(tokenHash: string): Promise<RefreshToken | null> {
    return this.prisma.refreshToken.findUnique({ where: { tokenHash } });
  }

  async rotate(id: string, next: StoreRefreshTokenData): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // Conditional update: of two parallel requests only one gets the row.
      const { count } = await tx.refreshToken.updateMany({
        where: { id, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now, rotatedAt: now },
      });
      if (count === 0) return false;
      await tx.refreshToken.create({ data: next });
      return true;
    });
  }

  async revoke(id: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Expired tokens and old reset codes serve no purpose any more. */
  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purgeExpired(): Promise<void> {
    const now = new Date();
    await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: now } },
    });
    await this.prisma.passwordResetCode.deleteMany({
      where: { expiresAt: { lt: new Date(now.getTime() - 86400000) } },
    });
  }
}
