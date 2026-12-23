import { Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { BattlePassService } from '../application/battle-pass.service';

@ApiTags('battle-pass')
@ApiBearerAuth()
@Controller('battle-pass')
export class BattlePassController {
  constructor(private readonly battlePass: BattlePassService) {}

  @Get('current')
  @ApiOperation({ summary: 'Active season, tiers, and my progress' })
  async current(@CurrentCharacter() me: CharacterRef) {
    return this.battlePass.current(me.id, me.userId);
  }

  @Post('claim/:tier')
  @ApiOperation({ summary: 'Claim the reward for a reached tier' })
  async claim(
    @CurrentCharacter() me: CharacterRef,
    @Param('tier', ParseIntPipe) tier: number,
  ) {
    return this.battlePass.claim(me.id, me.userId, tier);
  }
}
