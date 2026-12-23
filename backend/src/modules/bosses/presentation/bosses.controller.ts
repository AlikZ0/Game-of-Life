import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { BossesService } from '../application/bosses.service';
import { BossResponseDto, CreateBossDto } from '../application/dto/boss.dto';

@ApiTags('bosses')
@ApiBearerAuth()
@Controller('bosses')
export class BossesController {
  constructor(private readonly bosses: BossesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a boss from a large goal' })
  create(
    @CurrentCharacter() me: CharacterRef,
    @Body() dto: CreateBossDto,
  ): Promise<BossResponseDto> {
    return this.bosses.create(me.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List the character’s bosses' })
  list(@CurrentCharacter() me: CharacterRef) {
    return this.bosses.list(me.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single boss with HP + linked quest count' })
  get(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.bosses.get(me.id, id);
  }

  @Get(':id/quests')
  @ApiOperation({ summary: 'ACTIVE quests attacking this boss' })
  quests(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.bosses.linkedQuests(me.id, id, me.timezone);
  }

  @Post(':id/abandon')
  @ApiOperation({ summary: 'Give up on a boss, without penalty' })
  abandon(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.bosses.abandon(me.id, id);
  }
}
