import { Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { StreaksService } from '../application/streaks.service';

@ApiTags('streaks')
@ApiBearerAuth()
@Controller('streaks')
export class StreaksController {
  constructor(private readonly streaks: StreaksService) {}

  @Get('me')
  @ApiOperation({ summary: 'Current streak, longest streak, and freezes' })
  me(@CurrentCharacter() me: CharacterRef) {
    return this.streaks.get(me.id, me.timezone);
  }

  @Post('freezes')
  @ApiOperation({ summary: 'Buy a streak freeze for 40 gold' })
  buyFreeze(@CurrentCharacter() me: CharacterRef) {
    return this.streaks.buyFreeze(me.id, me.userId);
  }
}
