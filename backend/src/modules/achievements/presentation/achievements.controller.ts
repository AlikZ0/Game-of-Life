import { Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { AchievementsService } from '../application/achievements.service';

@ApiTags('achievements')
@ApiBearerAuth()
@Controller('achievements')
export class AchievementsController {
  constructor(private readonly achievements: AchievementsService) {}

  @Get()
  @ApiOperation({ summary: 'List all achievements with unlock status' })
  list(@CurrentCharacter() me: CharacterRef) {
    return this.achievements.list(me.id);
  }

  @Post('evaluate')
  @ApiOperation({
    summary: 'Re-check and unlock any newly earned achievements',
  })
  evaluate(@CurrentCharacter() me: CharacterRef) {
    return this.achievements.evaluate(me.id);
  }
}
