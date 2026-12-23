import { RefreshToken } from '@prisma/client';

export const REFRESH_TOKEN_REPOSITORY = Symbol('REFRESH_TOKEN_REPOSITORY');

export interface StoreRefreshTokenData {
  userId: string;
  tokenHash: string;
  /** Shared by all tokens that descend from one sign-in. */
  familyId: string;
  userAgent?: string;
  ip?: string;
  expiresAt: Date;
}

export interface RefreshTokenRepository {
  store(data: StoreRefreshTokenData): Promise<void>;
  findByHash(tokenHash: string): Promise<RefreshToken | null>;
  /** Swap a live token for `next`. False if it was used or revoked already. */
  rotate(id: string, next: StoreRefreshTokenData): Promise<boolean>;
  revoke(id: string): Promise<void>;
  revokeFamily(familyId: string): Promise<void>;
}
