import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  MinLength,
} from 'class-validator';

/** Addresses are stored and looked up in lower case. */
const NormalizeEmail = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

export class RegisterDto {
  @ApiProperty({ example: 'hero@lifequest.app' })
  @NormalizeEmail()
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Str0ng-Passw0rd!', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}

export class LoginDto {
  @ApiProperty({ example: 'hero@lifequest.app' })
  @NormalizeEmail()
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Str0ng-Passw0rd!' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  password!: string;
}

export class OAuthDto {
  @ApiProperty({ description: 'ID token returned by Google/Apple SDK' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  idToken!: string;
}

export class RefreshDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  refreshToken!: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'hero@lifequest.app' })
  @NormalizeEmail()
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty({ example: 'hero@lifequest.app' })
  @NormalizeEmail()
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '482913', description: 'Code from the email' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code!: string;

  @ApiProperty({ example: 'Str0ng-Passw0rd!', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}

export class DeleteAccountDto {
  @ApiPropertyOptional({ description: 'Required if the account has one' })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  password?: string;
}

export class AuthUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
}

export class MeDto extends AuthUserDto {
  @ApiProperty({ description: 'Same as id' }) userId!: string;
  @ApiPropertyOptional() characterId?: string;
  @ApiProperty() hasCharacter!: boolean;
}

export class AuthTokensDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty()
  refreshToken!: string;

  @ApiProperty({ example: 900, description: 'Access token TTL in seconds' })
  expiresIn!: number;

  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;

  @ApiProperty()
  hasCharacter!: boolean;
}
