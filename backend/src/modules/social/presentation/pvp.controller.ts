import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { CreatePvpChallengeDto } from '../application/dto/pvp.dto';
import { PvpService } from '../application/pvp.service';

@ApiTags('pvp')
@ApiBearerAuth()
@Controller('pvp')
export class PvpController {
  constructor(private readonly pvp: PvpService) {}

  @Post()
  @ApiOperation({ summary: 'Challenge another character to a 7-day duel' })
  create(
    @CurrentCharacter() me: CharacterRef,
    @Body() dto: CreatePvpChallengeDto,
  ) {
    return this.pvp.create(me.id, dto);
  }

  @Post(':id/accept')
  @ApiOperation({ summary: 'Accept a pending challenge (opponent only)' })
  accept(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.pvp.accept(me.id, id);
  }

  @Post(':id/decline')
  @ApiOperation({ summary: 'Decline or withdraw a pending challenge' })
  decline(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.pvp.decline(me.id, id);
  }

  @Get()
  @ApiOperation({ summary: 'List my challenges (as challenger or opponent)' })
  listMine(@CurrentCharacter() me: CharacterRef) {
    return this.pvp.listMine(me.id);
  }

  @Get(':id/standings')
  @ApiOperation({ summary: 'Duel standings (participants only)' })
  standings(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.pvp.standings(me.id, id);
  }
}
