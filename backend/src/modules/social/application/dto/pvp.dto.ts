import { ApiProperty } from '@nestjs/swagger';
import { PvpMetric } from '@prisma/client';
import { IsIn, IsString, Length } from 'class-validator';
import { SCORED_METRICS } from '../../domain/metrics';

export class CreatePvpChallengeDto {
  @ApiProperty({
    description: 'characterId of the opponent to challenge',
    example: 'ckxyz...',
  })
  @IsString()
  @Length(1, 64)
  opponentId!: string;

  @ApiProperty({ enum: SCORED_METRICS, example: PvpMetric.XP })
  @IsIn(SCORED_METRICS)
  metric!: PvpMetric;
}
