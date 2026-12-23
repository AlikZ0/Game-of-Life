import { AuthProvider, User } from '@prisma/client';

/** Port (interface) for user persistence — implemented in the infra layer. */
export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

export type AccountUser = User & { character: { id: string } | null };

export interface ExternalIdentity {
  provider: AuthProvider;
  providerId: string;
}

export interface CreateUserData {
  email: string;
  passwordHash?: string;
  emailVerified?: boolean;
  identity?: ExternalIdentity;
}

export interface UserRepository {
  findById(id: string): Promise<AccountUser | null>;
  findByEmail(email: string): Promise<AccountUser | null>;
  findByIdentity(identity: ExternalIdentity): Promise<AccountUser | null>;
  create(data: CreateUserData): Promise<AccountUser>;
  /** Link an external sign-in whose provider has verified the user's email. */
  linkIdentity(
    user: AccountUser,
    identity: ExternalIdentity,
  ): Promise<AccountUser>;
  markLoggedIn(id: string): Promise<void>;
}
