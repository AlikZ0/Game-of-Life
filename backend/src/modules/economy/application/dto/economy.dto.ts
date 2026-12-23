import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export class CreateShopRewardDto {
  @ApiProperty({ example: '1 hour of gaming' })
  @IsString()
  @Length(2, 80)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 300)
  description?: string;

  @ApiProperty({ example: 150 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  goldCost!: number;

  @ApiPropertyOptional({ description: 'null = unlimited' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  stock?: number;
}

export class EquipItemDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  equipped?: boolean;
}
