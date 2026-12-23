import { Controller, Get, Headers, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { AiCoachService } from '../application/ai-coach.service';

@ApiTags('ai-coach')
@ApiBearerAuth()
@Controller('ai-coach')
export class AiCoachController {
  constructor(private readonly coach: AiCoachService) {}

  // Each call may reach a paid LLM.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('analyze')
  @ApiOperation({ summary: 'Analyze habits, weak areas and predict progress' })
  analyze(
    @CurrentCharacter() me: CharacterRef,
    @Headers('accept-language') language?: string,
  ) {
    return this.coach.analyze(me, language);
  }

  @Post('generate-quests')
  @ApiOperation({ summary: 'Generate personalised quest suggestions' })
  async generate(@CurrentCharacter() me: CharacterRef) {
    const analysis = await this.coach.analyze(me);
    return analysis.suggestedQuests;
  }
}
