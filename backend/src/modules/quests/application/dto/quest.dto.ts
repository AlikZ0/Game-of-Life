import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Difficulty, QuestCadence } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SKILL_KEYS } from '../../../skills/domain/skill-catalog';

export class RepeatRuleDto {
  @ApiProperty({
    example: [1, 3, 5],
    description: 'Days a daily quest is due, 1 = Monday … 7 = Sunday',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  daysOfWeek!: number[];
}

// No property initialisers here: PartialType copies them, and a PATCH with only
// a title would silently reset the other fields. Defaults live in the service.
export class CreateQuestDto {
  @ApiProperty({ example: 'Code for 45 minutes' })
  @IsString()
  @Length(2, 120)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 500)
  description?: string;

  @ApiPropertyOptional({ enum: QuestCadence, default: QuestCadence.DAILY })
  @IsOptional()
  @IsEnum(QuestCadence)
  cadence?: QuestCadence;

  @ApiPropertyOptional({ enum: Difficulty, default: Difficulty.MEDIUM })
  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  @ApiPropertyOptional({
    enum: SKILL_KEYS,
    description: 'Skill to award XP to; null clears it',
  })
  @IsOptional()
  @IsIn(SKILL_KEYS)
  skillKey?: string | null;

  @ApiPropertyOptional({
    description: 'Own active boss this quest damages; null unlinks it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  bossId?: string | null;

  @ApiPropertyOptional({
    type: RepeatRuleDto,
    description: 'Limits a DAILY quest to certain weekdays; null = every day',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => RepeatRuleDto)
  repeatRule?: RepeatRuleDto | null;
}

export class UpdateQuestDto extends PartialType(CreateQuestDto) {}

export class QuestResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiPropertyOptional() description?: string | null;
  @ApiProperty({ enum: QuestCadence }) cadence!: QuestCadence;
  @ApiProperty({ enum: Difficulty }) difficulty!: Difficulty;
  @ApiProperty() status!: string;
  @ApiProperty({ description: 'XP for a completion, before streak bonus' })
  xpReward!: number;
  @ApiProperty({ description: 'Gold for a completion, before streak bonus' })
  goldReward!: number;
  @ApiPropertyOptional() skillKey?: string | null;
  @ApiProperty() energyCost!: number;
  @ApiProperty({ description: 'Damage dealt to the linked boss' })
  damage!: number;
  @ApiPropertyOptional() bossId?: string | null;
  @ApiPropertyOptional({ type: RepeatRuleDto })
  repeatRule?: RepeatRuleDto | null;
  @ApiProperty({ description: 'Whether it is already completed this period' })
  completedThisPeriod!: boolean;
  @ApiProperty({ description: 'False on days excluded by repeatRule' })
  dueToday!: boolean;
}

export class QuestCompletionResultDto {
  @ApiProperty() questId!: string;
  @ApiProperty() xpAwarded!: number;
  @ApiProperty() goldAwarded!: number;
  @ApiProperty() levelsGained!: number;
  @ApiProperty() newLevel!: number;
  @ApiProperty() goldBalance!: number;
  @ApiPropertyOptional() skillKey?: string | null;
  @ApiPropertyOptional({ description: 'Damage dealt to a linked boss, if any' })
  bossDamage?: number;
  @ApiPropertyOptional() bossDefeated?: boolean;
  @ApiProperty() streak!: number;
  @ApiPropertyOptional({ description: 'Streak milestone reached just now' })
  streakMilestone?: number;
  @ApiProperty({ description: 'Rewards were reduced: energy ran out' })
  fatigued!: boolean;
}
