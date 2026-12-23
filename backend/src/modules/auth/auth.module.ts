import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { MailerService } from '../../infra/mail/mailer.service';
import { MonetizationModule } from '../monetization/monetization.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { SocialModule } from '../social/social.module';
import { AccountService } from './application/account.service';
import { AuthService } from './application/auth.service';
import { PasswordResetService } from './application/password-reset.service';
import { REFRESH_TOKEN_REPOSITORY } from './domain/refresh-token.repository';
import { USER_REPOSITORY } from './domain/user.repository';
import { JwtStrategy } from './infrastructure/jwt.strategy';
import { OAuthVerifier } from './infrastructure/oauth-verifier';
import { PasswordHasher } from './infrastructure/password.hasher';
import { PrismaRefreshTokenRepository } from './infrastructure/prisma-refresh-token.repository';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository';
import { TokenService } from './infrastructure/token.service';
import { AuthController } from './presentation/auth.controller';

@Module({
  imports: [
    PassportModule,
    JwtModule.register({}),
    RealtimeModule,
    SocialModule,
    MonetizationModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordResetService,
    AccountService,
    TokenService,
    PasswordHasher,
    OAuthVerifier,
    MailerService,
    JwtStrategy,
    { provide: USER_REPOSITORY, useClass: PrismaUserRepository },
    {
      provide: REFRESH_TOKEN_REPOSITORY,
      useClass: PrismaRefreshTokenRepository,
    },
  ],
  exports: [TokenService],
})
export class AuthModule {}
