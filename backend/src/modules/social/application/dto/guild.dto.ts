import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PvpMetric } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';
import { SCORED_METRICS } from '../../domain/metrics';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateGuildDto {
  @ApiProperty({ example: 'Dawn Raiders' })
  @Transform(trim)
  @IsString()
  @Length(3, 40)
  name!: string;

  @ApiProperty({ example: 'DAWN', description: 'Short 2–5 char tag' })
  @IsString()
  @Matches(/^[\p{L}\p{N}]{2,5}$/u, {
    message: 'tag must be 2-5 letters or digits',
  })
  tag!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 300)
  description?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Private guilds are joined with an invite code',
  })
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;
}

export class JoinGuildDto {
  @ApiPropertyOptional({ description: 'Required for private guilds' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  inviteCode?: string;
}

export class JoinByCodeDto {
  @ApiProperty({ example: 'K7Q2M9XA' })
  @IsString()
  @Length(4, 32)
  inviteCode!: string;
}

export class GuildListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name or tag' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  search?: string;
}

export class GuildMessageDto {
  @ApiProperty({ example: 'Great work on the weekly mission, everyone!' })
  @Transform(trim)
  @IsString()
  @Length(1, 500)
  body!: string;
}

export class CreateGuildMissionDto {
  @ApiProperty({ example: 'Collectively earn 5,000 XP this week' })
  @Transform(trim)
  @IsString()
  @Length(3, 120)
  title!: string;

  @ApiProperty({ example: 5000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  targetValue!: number;

  @ApiPropertyOptional({ enum: SCORED_METRICS, default: PvpMetric.XP })
  @IsOptional()
  @IsIn(SCORED_METRICS)
  metric?: PvpMetric;

  @ApiPropertyOptional({
    description: 'ISO date the mission expires, up to 30 days; default +7 days',
  })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}
