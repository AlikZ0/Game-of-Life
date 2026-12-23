import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import {
  CreateGuildDto,
  CreateGuildMissionDto,
  GuildListQueryDto,
  GuildMessageDto,
  JoinByCodeDto,
  JoinGuildDto,
} from '../application/dto/guild.dto';
import { GuildsService } from '../application/guilds.service';

const JOIN_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
const CHAT_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

@ApiTags('guilds')
@ApiBearerAuth()
@Controller('guilds')
export class GuildsController {
  constructor(private readonly guilds: GuildsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a guild (creator becomes LEADER)' })
  create(@CurrentCharacter() me: CharacterRef, @Body() dto: CreateGuildDto) {
    return this.guilds.create(me.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Public guilds, by XP; optional name/tag search' })
  list(@Query() query: GuildListQueryDto) {
    return this.guilds.listPublic(query);
  }

  @Get('me')
  @ApiOperation({ summary: 'My guild with members and missions, or null' })
  mine(@CurrentCharacter() me: CharacterRef) {
    return this.guilds.mine(me.id);
  }

  @Post('join')
  @Throttle(JOIN_THROTTLE)
  @ApiOperation({ summary: 'Join a guild by its invite code' })
  joinByCode(@CurrentCharacter() me: CharacterRef, @Body() dto: JoinByCodeDto) {
    return this.guilds.joinByCode(me.id, dto.inviteCode);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Guild card; members also get members + missions' })
  get(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.guilds.get(me.id, id);
  }

  @Post(':id/join')
  @Throttle(JOIN_THROTTLE)
  @ApiOperation({ summary: 'Join a guild; private ones need inviteCode' })
  join(
    @CurrentCharacter() me: CharacterRef,
    @Param('id') id: string,
    @Body() dto?: JoinGuildDto,
  ) {
    return this.guilds.join(me.id, id, dto?.inviteCode);
  }

  @Post(':id/leave')
  @ApiOperation({ summary: 'Leave a guild; a leader hands over first' })
  leave(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.guilds.leave(me.id, id);
  }

  @Get(':id/leaderboard')
  @ApiOperation({ summary: 'Members ranked by weekly XP (members only)' })
  leaderboard(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.guilds.leaderboard(me.id, id);
  }

  @Get(':id/messages')
  @ApiOperation({ summary: 'Recent guild chat messages (members only)' })
  messages(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.guilds.messages(me.id, id);
  }

  @Post(':id/messages')
  @Throttle(CHAT_THROTTLE)
  @ApiOperation({ summary: 'Post a message to guild chat (members only)' })
  postMessage(
    @CurrentCharacter() me: CharacterRef,
    @Param('id') id: string,
    @Body() dto: GuildMessageDto,
  ) {
    return this.guilds.postMessage(me.id, id, dto);
  }

  @Get(':id/missions')
  @ApiOperation({ summary: 'List guild missions (members only)' })
  missions(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.guilds.listMissions(me.id, id);
  }

  @Post(':id/missions')
  @ApiOperation({ summary: 'Create a guild mission (leader only)' })
  createMission(
    @CurrentCharacter() me: CharacterRef,
    @Param('id') id: string,
    @Body() dto: CreateGuildMissionDto,
  ) {
    return this.guilds.createMission(me.id, id, dto);
  }
}
