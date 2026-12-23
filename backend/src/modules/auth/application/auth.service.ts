import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthProvider } from '@prisma/client';
import { randomUUID } from 'crypto';
import { isUniqueViolation } from '../../../common/errors/prisma-errors';
import {
  REFRESH_TOKEN_REPOSITORY,
  RefreshTokenRepository,
} from '../domain/refresh-token.repository';
import {
  AccountUser,
  USER_REPOSITORY,
  UserRepository,
} from '../domain/user.repository';
import { OAuthProfile, OAuthVerifier } from '../infrastructure/oauth-verifier';
import { PasswordHasher } from '../infrastructure/password.hasher';
import { TokenService } from '../infrastructure/token.service';
import { AuthTokensDto } from './dto/auth.dto';

export interface RequestContext {
  userAgent?: string;
  ip?: string;
}

/**
 * A client that lost the response may repeat a refresh right away; that alone
 * isn't a reason to end the whole session.
 */
const REUSE_GRACE_MS = 10_000;

/**
 * Application service coordinating the authentication use cases. Depends only on
 * domain ports + infrastructure services (via DI tokens), never on Prisma
 * directly — keeping the use-case layer persistence-agnostic.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(REFRESH_TOKEN_REPOSITORY)
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly oauth: OAuthVerifier,
  ) {}

  async register(
    email: string,
    password: string,
    ctx: RequestContext,
  ): Promise<AuthTokensDto> {
    const existing = await this.users.findByEmail(email);
    if (existing) throw new ConflictException('Email already registered');
    const passwordHash = await this.hasher.hash(password);
    let user: AccountUser;
    try {
      user = await this.users.create({ email, passwordHash });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException('Email already registered');
      }
      throw e;
    }
    return this.issueTokens(user, ctx);
  }

  async login(
    email: string,
    password: string,
    ctx: RequestContext,
  ): Promise<AuthTokensDto> {
    const user = await this.users.findByEmail(email);
    // Always do the hashing work, so the answer takes equally long whether or
    // not the account exists.
    const ok = await this.hasher.verifyOrDummy(user?.passwordHash, password);
    if (!user || !ok || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }
    await this.users.markLoggedIn(user.id);
    return this.issueTokens(user, ctx);
  }

  async loginWithGoogle(
    idToken: string,
    ctx: RequestContext,
  ): Promise<AuthTokensDto> {
    const profile = await this.oauth.verifyGoogle(idToken);
    return this.loginWithIdentity(AuthProvider.GOOGLE, profile, ctx);
  }

  async loginWithApple(
    idToken: string,
    ctx: RequestContext,
  ): Promise<AuthTokensDto> {
    const profile = await this.oauth.verifyApple(idToken);
    return this.loginWithIdentity(AuthProvider.APPLE, profile, ctx);
  }

  /**
   * Exchange a refresh token for a new pair. Each token works once; if a spent
   * one shows up later, it leaked, and every token of that sign-in is revoked.
   */
  async refresh(rawToken: string, ctx: RequestContext): Promise<AuthTokensDto> {
    const invalid = () => new UnauthorizedException('Invalid refresh token');
    const stored = await this.refreshTokens.findByHash(
      this.tokens.hashRefresh(rawToken),
    );
    if (!stored) throw invalid();

    if (stored.revokedAt) {
      const reused =
        stored.rotatedAt &&
        Date.now() - stored.rotatedAt.getTime() > REUSE_GRACE_MS;
      if (reused && stored.familyId) {
        this.logger.warn(`Spent refresh token reused, user ${stored.userId}`);
        await this.refreshTokens.revokeFamily(stored.familyId);
      }
      throw invalid();
    }
    if (stored.expiresAt <= new Date()) throw invalid();

    const user = await this.users.findById(stored.userId);
    if (!user?.isActive) throw invalid();

    const { data, tokens } = await this.newTokens(
      user,
      ctx,
      stored.familyId ?? randomUUID(),
    );
    if (!(await this.refreshTokens.rotate(stored.id, data))) throw invalid();
    return tokens;
  }

  /** Always succeeds: logging out with an unknown token is still logged out. */
  async logout(rawToken: string): Promise<void> {
    const stored = await this.refreshTokens.findByHash(
      this.tokens.hashRefresh(rawToken),
    );
    if (stored) await this.refreshTokens.revoke(stored.id);
  }

  /**
   * Find the account for an external sign-in, link it to an existing account
   * with the same email, or create one. Linking requires that the provider has
   * verified the address.
   */
  private async loginWithIdentity(
    provider: AuthProvider,
    profile: OAuthProfile,
    ctx: RequestContext,
  ): Promise<AuthTokensDto> {
    const identity = { provider, providerId: profile.providerId };
    const email = profile.email.trim().toLowerCase();
    let user = await this.users.findByIdentity(identity);

    if (!user) {
      if (!email) {
        throw new BadRequestException(
          'The provider did not share an email address',
        );
      }
      try {
        const existing = await this.users.findByEmail(email);
        if (existing && !profile.emailVerified) {
          throw new ConflictException('Email already registered');
        }
        user = existing
          ? await this.users.linkIdentity(existing, identity)
          : await this.users.create({
              email,
              emailVerified: profile.emailVerified,
              identity,
            });
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        // A parallel request has just done the same.
        user = await this.users.findByIdentity(identity);
        if (!user) throw new ConflictException('Email already registered');
      }
    }

    if (!user.isActive) throw new UnauthorizedException('Invalid credentials');
    await this.users.markLoggedIn(user.id);
    return this.issueTokens(user, ctx);
  }

  private async issueTokens(
    user: AccountUser,
    ctx: RequestContext,
  ): Promise<AuthTokensDto> {
    const { data, tokens } = await this.newTokens(user, ctx, randomUUID());
    await this.refreshTokens.store(data);
    return tokens;
  }

  private async newTokens(
    user: AccountUser,
    ctx: RequestContext,
    familyId: string,
  ) {
    const refresh = this.tokens.generateRefreshToken();
    const tokens: AuthTokensDto = {
      accessToken: await this.tokens.signAccessToken({
        sub: user.id,
        email: user.email,
      }),
      refreshToken: refresh.raw,
      expiresIn: this.tokens.accessTtl,
      hasCharacter: Boolean(user.character),
      user: { id: user.id, email: user.email },
    };
    const data = {
      userId: user.id,
      tokenHash: refresh.hash,
      familyId,
      userAgent: ctx.userAgent?.slice(0, 255),
      ip: ctx.ip,
      expiresAt: refresh.expiresAt,
    };
    return { data, tokens };
  }
}
