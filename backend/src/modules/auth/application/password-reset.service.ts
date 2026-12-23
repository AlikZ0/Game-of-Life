import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { MailerService } from '../../../infra/mail/mailer.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { PasswordHasher } from '../infrastructure/password.hasher';

const MINUTE = 60_000;
const CODE_TTL_MS = 15 * MINUTE;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;

/** "Forgot password": a short-lived one-time code sent by email. */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly hasher: PasswordHasher,
    private readonly realtime: RealtimeGateway,
    private readonly config: ConfigService,
  ) {}

  /**
   * Answers the same way, and equally fast, for every address: lookup and
   * delivery happen in the background.
   */
  request(email: string): void {
    if (!this.mailer.enabled) {
      throw new ServiceUnavailableException('Email is not configured');
    }
    void this.sendCode(email).catch((err) =>
      this.logger.error(`Password reset mail failed: ${String(err)}`),
    );
  }

  async sendCode(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user?.isActive) return;

    const now = Date.now();
    const recent = await this.prisma.passwordResetCode.findMany({
      where: {
        userId: user.id,
        createdAt: { gt: new Date(now - 60 * MINUTE) },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (recent.length >= MAX_CODES_PER_HOUR) return;
    if (recent.length && now - recent[0].createdAt.getTime() < MINUTE) return;

    const code = String(randomInt(1_000_000)).padStart(6, '0');
    await this.prisma.passwordResetCode.create({
      data: {
        userId: user.id,
        codeHash: this.hash(user.id, code),
        expiresAt: new Date(now + CODE_TTL_MS),
      },
    });
    await this.mailer.send({
      to: user.email,
      subject: `${code} is your Life Quest code`,
      text:
        `Your password reset code: ${code}\n\n` +
        'It works once, for 15 minutes. If you did not ask for it, ignore ' +
        'this message: your password stays the same.',
    });
  }

  /** Set a new password with the latest code. Signs out every device. */
  async reset(email: string, code: string, password: string): Promise<void> {
    const invalid = () => new BadRequestException('Invalid or expired code');
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user?.isActive) throw invalid();

    const latest = await this.prisma.passwordResetCode.findFirst({
      where: {
        userId: user.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest) throw invalid();

    // Count the attempt before comparing, so parallel guesses count too.
    const { count } = await this.prisma.passwordResetCode.updateMany({
      where: { id: latest.id, usedAt: null, attempts: { lt: MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    const expected = Buffer.from(latest.codeHash);
    const actual = Buffer.from(this.hash(user.id, code));
    const matches =
      expected.length === actual.length && timingSafeEqual(expected, actual);
    if (count === 0 || !matches) throw invalid();

    const passwordHash = await this.hasher.hash(password);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const used = await tx.passwordResetCode.updateMany({
        where: { id: latest.id, usedAt: null },
        data: { usedAt: now },
      });
      if (used.count === 0) throw invalid();
      await tx.passwordResetCode.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, emailVerified: true },
      });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
    });
    this.realtime.disconnectUser(user.id);
  }

  /** Keyed, because a bare hash of six digits is trivially reversed. */
  private hash(userId: string, code: string): string {
    return createHmac(
      'sha256',
      this.config.getOrThrow<string>('jwt.accessSecret'),
    )
      .update(`password-reset:${userId}:${code}`)
      .digest('hex');
  }
}
