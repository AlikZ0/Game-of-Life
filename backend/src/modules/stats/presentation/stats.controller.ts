import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { DaysQueryDto } from '../../../common/dto/days-query.dto';
import { StatsService } from '../application/stats.service';

@ApiTags('stats')
@ApiBearerAuth()
@Controller('stats')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Headline statistics dashboard' })
  dashboard(@CurrentCharacter() me: CharacterRef) {
    return this.stats.dashboard(me.id, me.timezone);
  }

  @Get('xp-series')
  @ApiOperation({ summary: 'Daily XP time-series for charts' })
  xpSeries(@CurrentCharacter() me: CharacterRef, @Query() query: DaysQueryDto) {
    return this.stats.xpSeries(me.id, query.days, me.timezone);
  }

  @Get('life-balance')
  @ApiOperation({ summary: 'Per-skill XP share + neglected-area flags' })
  lifeBalance(@CurrentCharacter() me: CharacterRef) {
    return this.stats.lifeBalance(me.id);
  }
}
