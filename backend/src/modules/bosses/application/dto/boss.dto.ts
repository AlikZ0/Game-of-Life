import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { BOSS_MAX_HP, BOSS_MIN_HP } from '../../../gamification/domain/rewards';

export class CreateBossDto {
  @ApiProperty({ example: 'Ship the App to the App Store' })
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 500)
  description?: string;

  @ApiProperty({
    example: 500,
    minimum: BOSS_MIN_HP,
    maximum: BOSS_MAX_HP,
    description: 'Total HP. The reward follows from it: XP = HP, gold = HP / 2',
  })
  @Type(() => Number)
  @IsInt()
  @Min(BOSS_MIN_HP)
  @Max(BOSS_MAX_HP)
  maxHp!: number;

  @ApiPropertyOptional({ description: 'ISO deadline' })
  @IsOptional()
  @IsISO8601()
  deadline?: string;
}

export class BossResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional() description?: string | null;
  @ApiProperty() maxHp!: number;
  @ApiProperty() currentHp!: number;
  @ApiProperty({ description: '0..1 remaining HP fraction' })
  hpFraction!: number;
  @ApiProperty() status!: string;
  @ApiProperty() rewardXp!: number;
  @ApiProperty() rewardGold!: number;
  @ApiPropertyOptional() deadline?: Date | null;
  @ApiProperty({ description: 'Quests linked to this boss' })
  linkedQuests!: number;
}
