import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { DaysQueryDto } from '../../../common/dto/days-query.dto';
import { SkillsService } from '../application/skills.service';

@ApiTags('skills')
@ApiBearerAuth()
@Controller('skills')
export class SkillsController {
  constructor(private readonly skills: SkillsService) {}

  @Get()
  @ApiOperation({
    summary: 'List the character’s skills with levels & progress',
  })
  list(@CurrentCharacter() me: CharacterRef) {
    return this.skills.list(me.id);
  }

  @Get('heatmap')
  @ApiOperation({ summary: 'Daily skill-XP heatmap for the last N days' })
  heatmap(@CurrentCharacter() me: CharacterRef, @Query() query: DaysQueryDto) {
    return this.skills.heatmap(me.id, query.days, me.timezone);
  }

  @Get(':key/history')
  @ApiOperation({ summary: 'Recent XP events for a single skill' })
  history(@CurrentCharacter() me: CharacterRef, @Param('key') key: string) {
    return this.skills.history(me.id, key);
  }
}
