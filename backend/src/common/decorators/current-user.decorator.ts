import {
  createParamDecorator,
  ExecutionContext,
  NotFoundException,
} from '@nestjs/common';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  characterId?: string;
  timezone?: string;
}

/** The acting character, as needed by the gameplay services. */
export interface CharacterRef {
  id: string;
  userId: string;
  timezone: string;
}

/**
 * Injects the authenticated principal (populated by JwtStrategy) into handlers.
 * Usage: `@CurrentUser() user: AuthenticatedUser`
 */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser;
    return data ? user?.[data] : user;
  },
);

/**
 * Injects the caller's character, already resolved by JwtStrategy, or answers
 * 404 when the account has not created one yet.
 * Usage: `@CurrentCharacter() me: CharacterRef`
 */
export const CurrentCharacter = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CharacterRef => {
    const user = ctx.switchToHttp().getRequest().user as AuthenticatedUser;
    if (!user?.characterId) throw new NotFoundException('Character not found');
    return {
      id: user.characterId,
      userId: user.userId,
      timezone: user.timezone ?? 'UTC',
    };
  },
);
