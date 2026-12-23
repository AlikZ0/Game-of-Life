import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthProvider } from '@prisma/client';
import { AuthService } from './auth.service';

/**
 * The authentication use cases: credential + OAuth sign-in, and — most
 * security-sensitive — refresh-token rotation. All ports/infrastructure are
 * mocked so the coordination logic is exercised in isolation.
 */
describe('AuthService', () => {
  const ctx = { userAgent: 'jest', ip: '127.0.0.1' };

  function build(
    overrides: {
      userByEmail?: unknown;
      userById?: unknown;
      userByProvider?: unknown;
      verifyPassword?: boolean;
      refresh?: Record<string, unknown>;
      rotated?: boolean;
      oauthProfile?: {
        providerId: string;
        email: string;
        emailVerified: boolean;
      };
    } = {},
  ) {
    const users = {
      findByEmail: jest.fn().mockResolvedValue(overrides.userByEmail ?? null),
      findById: jest.fn().mockResolvedValue(overrides.userById ?? null),
      findByIdentity: jest
        .fn()
        .mockResolvedValue(overrides.userByProvider ?? null),
      create: jest.fn().mockImplementation(({ email }) =>
        Promise.resolve({
          id: 'u-new',
          email,
          isActive: true,
          character: null,
        }),
      ),
      linkIdentity: jest
        .fn()
        .mockImplementation((user) => Promise.resolve(user)),
      markLoggedIn: jest.fn().mockResolvedValue(undefined),
    };
    const refreshTokens = {
      findByHash: jest.fn().mockResolvedValue(
        overrides.refresh
          ? {
              id: 'rt1',
              userId: 'u1',
              familyId: 'fam',
              revokedAt: null,
              rotatedAt: null,
              expiresAt: new Date('2099-01-01'),
              ...overrides.refresh,
            }
          : null,
      ),
      rotate: jest.fn().mockResolvedValue(overrides.rotated ?? true),
      revoke: jest.fn().mockResolvedValue(undefined),
      revokeFamily: jest.fn().mockResolvedValue(undefined),
      store: jest.fn().mockResolvedValue(undefined),
    };
    const hasher = {
      hash: jest.fn().mockResolvedValue('hashed-pw'),
      verifyOrDummy: jest
        .fn()
        .mockResolvedValue(overrides.verifyPassword ?? true),
    };
    const tokens = {
      accessTtl: 900,
      signAccessToken: jest.fn().mockResolvedValue('access-jwt'),
      generateRefreshToken: jest.fn().mockReturnValue({
        raw: 'raw-refresh',
        hash: 'refresh-hash',
        expiresAt: new Date('2099-01-01'),
      }),
      hashRefresh: jest.fn((raw: string) => `hash:${raw}`),
    };
    const oauth = {
      verifyGoogle: jest.fn().mockResolvedValue(
        overrides.oauthProfile ?? {
          providerId: 'g-123',
          email: 'g@lifequest.app',
          emailVerified: true,
        },
      ),
      verifyApple: jest.fn().mockResolvedValue(
        overrides.oauthProfile ?? {
          providerId: 'a-123',
          email: '',
          emailVerified: false,
        },
      ),
    };
    const service = new AuthService(
      users as never,
      refreshTokens as never,
      hasher as never,
      tokens as never,
      oauth as never,
    );
    return { service, users, refreshTokens, hasher, tokens, oauth };
  }

  // ── register ────────────────────────────────────────────
  describe('register', () => {
    it('rejects a duplicate email without creating a user', async () => {
      const { service, users } = build({ userByEmail: { id: 'u1' } });
      await expect(
        service.register('a@b.co', 'pw', ctx),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(users.create).not.toHaveBeenCalled();
    });

    it('hashes the password, creates the account and issues tokens', async () => {
      const { service, users, hasher, refreshTokens } = build();
      const res = await service.register('a@b.co', 'Str0ng!', ctx);

      expect(hasher.hash).toHaveBeenCalledWith('Str0ng!');
      expect(users.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'a@b.co',
          passwordHash: 'hashed-pw',
        }),
      );
      expect(res).toMatchObject({
        accessToken: 'access-jwt',
        refreshToken: 'raw-refresh',
        expiresIn: 900,
        hasCharacter: false,
      });
      // the refresh token is persisted (hashed), never the raw value
      expect(refreshTokens.store).toHaveBeenCalledWith(
        expect.objectContaining({ tokenHash: 'refresh-hash' }),
      );
    });
  });

  // ── login ───────────────────────────────────────────────
  describe('login', () => {
    it('rejects an unknown email', async () => {
      const { service } = build({ userByEmail: null, verifyPassword: false });
      await expect(service.login('x@y.z', 'pw', ctx)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejects a wrong password', async () => {
      const { service } = build({
        userByEmail: { id: 'u1', passwordHash: 'h' },
        verifyPassword: false,
      });
      await expect(service.login('x@y.z', 'pw', ctx)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('issues tokens and stamps last-login on success', async () => {
      const { service, users } = build({
        userByEmail: {
          id: 'u1',
          email: 'x@y.z',
          passwordHash: 'h',
          isActive: true,
          character: { id: 'c1' },
        },
        verifyPassword: true,
      });
      const res = await service.login('x@y.z', 'pw', ctx);
      expect(users.markLoggedIn).toHaveBeenCalledWith('u1');
      expect(res).toMatchObject({
        accessToken: 'access-jwt',
        hasCharacter: true,
        user: { id: 'u1', email: 'x@y.z' },
      });
    });

    it('rejects a deactivated account', async () => {
      const { service } = build({
        userByEmail: { id: 'u1', passwordHash: 'h', isActive: false },
      });
      await expect(service.login('x@y.z', 'pw', ctx)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  // ── refresh rotation (security-critical) ─────────────────
  describe('refresh', () => {
    const active = {
      id: 'u1',
      email: 'x@y.z',
      isActive: true,
      character: null,
    };

    const rejects = async (service: AuthService) =>
      expect(service.refresh('raw', ctx)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

    it('rejects an unknown token', async () => {
      await rejects(build({ userById: active }).service);
    });

    it('rejects an expired token', async () => {
      const refresh = { expiresAt: new Date(0) };
      await rejects(build({ refresh, userById: active }).service);
    });

    it('swaps the token for a fresh pair of the same family', async () => {
      const { service, refreshTokens } = build({
        refresh: {},
        userById: active,
      });
      const res = await service.refresh('raw', ctx);
      expect(refreshTokens.rotate).toHaveBeenCalledWith(
        'rt1',
        expect.objectContaining({ tokenHash: 'refresh-hash', familyId: 'fam' }),
      );
      expect(res.refreshToken).toBe('raw-refresh');
    });

    it('rejects when a parallel request has used the token first', async () => {
      await rejects(
        build({ refresh: {}, userById: active, rotated: false }).service,
      );
    });

    it('ends the session when a spent token shows up later', async () => {
      const spent = new Date(Date.now() - 60_000);
      const { service, refreshTokens } = build({
        refresh: { revokedAt: spent, rotatedAt: spent },
        userById: active,
      });
      await rejects(service);
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith('fam');
    });

    it('keeps the session when a client merely retries at once', async () => {
      const spent = new Date();
      const { service, refreshTokens } = build({
        refresh: { revokedAt: spent, rotatedAt: spent },
        userById: active,
      });
      await rejects(service);
      expect(refreshTokens.revokeFamily).not.toHaveBeenCalled();
    });

    it('rejects when the user is gone or deactivated', async () => {
      for (const userById of [null, { ...active, isActive: false }]) {
        const { service, refreshTokens } = build({ refresh: {}, userById });
        await rejects(service);
        expect(refreshTokens.rotate).not.toHaveBeenCalled();
      }
    });
  });

  // ── logout ──────────────────────────────────────────────
  describe('logout', () => {
    it('revokes a known refresh token', async () => {
      const { service, refreshTokens } = build({ refresh: {} });
      await service.logout('raw');
      expect(refreshTokens.revoke).toHaveBeenCalledWith('rt1');
    });

    it('is a no-op for an unknown token', async () => {
      const { service, refreshTokens } = build();
      await service.logout('raw');
      expect(refreshTokens.revoke).not.toHaveBeenCalled();
    });
  });

  // ── OAuth upsert ─────────────────────────────────────────
  describe('OAuth sign-in', () => {
    it('reuses an existing provider-linked account without creating', async () => {
      const { service, users } = build({
        userByProvider: {
          id: 'u1',
          email: 'g@lifequest.app',
          isActive: true,
          character: null,
        },
      });
      await service.loginWithGoogle('idtoken', ctx);
      expect(users.create).not.toHaveBeenCalled();
      expect(users.markLoggedIn).toHaveBeenCalledWith('u1');
    });

    it('creates a new account for a first-time Google user', async () => {
      const { service, users } = build({
        userByProvider: null,
        userByEmail: null,
        oauthProfile: {
          providerId: 'g-9',
          email: 'new@lifequest.app',
          emailVerified: true,
        },
      });
      await service.loginWithGoogle('idtoken', ctx);
      expect(users.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'new@lifequest.app',
          emailVerified: true,
          identity: { provider: AuthProvider.GOOGLE, providerId: 'g-9' },
        }),
      );
    });

    it('links to an existing email account instead of duplicating it', async () => {
      const { service, users } = build({
        userByProvider: null,
        userByEmail: {
          id: 'u-existing',
          email: 'same@lifequest.app',
          isActive: true,
          character: null,
        },
        oauthProfile: {
          providerId: 'g-9',
          email: 'same@lifequest.app',
          emailVerified: true,
        },
      });
      await service.loginWithGoogle('idtoken', ctx);
      expect(users.create).not.toHaveBeenCalled();
      expect(users.linkIdentity).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'u-existing' }),
        { provider: AuthProvider.GOOGLE, providerId: 'g-9' },
      );
      expect(users.markLoggedIn).toHaveBeenCalledWith('u-existing');
    });

    it('does not link when the provider has not verified the email', async () => {
      const { service, users } = build({
        userByEmail: { id: 'u-existing', email: 'same@lifequest.app' },
        oauthProfile: {
          providerId: 'g-9',
          email: 'same@lifequest.app',
          emailVerified: false,
        },
      });
      await expect(
        service.loginWithGoogle('idtoken', ctx),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(users.linkIdentity).not.toHaveBeenCalled();
    });

    it('asks for an email when a new Apple user shares none', async () => {
      const { service, users } = build({
        oauthProfile: { providerId: 'a-9', email: '', emailVerified: false },
      });
      await expect(
        service.loginWithApple('idtoken', ctx),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(users.create).not.toHaveBeenCalled();
    });
  });
});
