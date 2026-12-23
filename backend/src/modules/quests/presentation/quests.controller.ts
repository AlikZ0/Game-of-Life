import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { QuestCadence } from '@prisma/client';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { QuestsService } from '../application/quests.service';
import {
  CreateQuestDto,
  QuestCompletionResultDto,
  QuestResponseDto,
  UpdateQuestDto,
} from '../application/dto/quest.dto';

@ApiTags('quests')
@ApiBearerAuth()
@Controller('quests')
export class QuestsController {
  constructor(private readonly quests: QuestsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a quest' })
  create(
    @CurrentCharacter() me: CharacterRef,
    @Body() dto: CreateQuestDto,
  ): Promise<QuestResponseDto> {
    return this.quests.create(me, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List quests, optionally filtered by cadence' })
  @ApiQuery({ name: 'cadence', enum: QuestCadence, required: false })
  list(
    @CurrentCharacter() me: CharacterRef,
    @Query('cadence', new ParseEnumPipe(QuestCadence, { optional: true }))
    cadence?: QuestCadence,
  ): Promise<QuestResponseDto[]> {
    return this.quests.list(me, cadence);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a quest' })
  update(
    @CurrentCharacter() me: CharacterRef,
    @Param('id') id: string,
    @Body() dto: UpdateQuestDto,
  ): Promise<QuestResponseDto> {
    return this.quests.update(me, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Archive (soft-delete) a quest' })
  async remove(
    @CurrentCharacter() me: CharacterRef,
    @Param('id') id: string,
  ): Promise<void> {
    await this.quests.remove(me, id);
  }

  @Post(':id/complete')
  @ApiOperation({ summary: 'Complete a quest and collect rewards' })
  complete(
    @CurrentCharacter() me: CharacterRef,
    @Param('id') id: string,
  ): Promise<QuestCompletionResultDto> {
    return this.quests.complete(me, id);
  }
}
