import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CharacterRef,
  CurrentCharacter,
} from '../../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { EconomyService } from '../application/economy.service';
import {
  CreateShopRewardDto,
  EquipItemDto,
} from '../application/dto/economy.dto';

@ApiTags('economy')
@ApiBearerAuth()
@Controller()
export class EconomyController {
  constructor(private readonly economy: EconomyService) {}

  @Get('shop')
  @ApiOperation({ summary: 'List the user’s custom shop rewards' })
  async listShop(@CurrentCharacter() me: CharacterRef) {
    return this.economy.listShop(me.id);
  }

  @Post('shop')
  @ApiOperation({ summary: 'Create a real-life reward redeemable with gold' })
  async createReward(
    @CurrentCharacter() me: CharacterRef,
    @Body() dto: CreateShopRewardDto,
  ) {
    return this.economy.createReward(me.id, dto);
  }

  @Delete('shop/:id')
  @ApiOperation({ summary: 'Deactivate a shop reward' })
  async deleteReward(
    @CurrentCharacter() me: CharacterRef,
    @Param('id') id: string,
  ) {
    await this.economy.deleteReward(me.id, id);
    return { success: true };
  }

  @Post('shop/:id/redeem')
  @ApiOperation({ summary: 'Spend gold to redeem a reward → inventory coupon' })
  async redeem(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.economy.redeem(me.id, id);
  }

  @Get('inventory')
  @ApiOperation({ summary: 'List owned cosmetics, titles, coupons and items' })
  async inventory(@CurrentCharacter() me: CharacterRef) {
    return this.economy.listInventory(me.id);
  }

  @Get('economy/ledger')
  @ApiOperation({
    summary: 'Paginated gold transaction history (newest first)',
  })
  async ledger(
    @CurrentCharacter() me: CharacterRef,
    @Query() query: PaginationQueryDto,
  ) {
    return this.economy.ledger(me.id, query);
  }

  @Post('inventory/:id/equip')
  @ApiOperation({ summary: 'Equip / unequip a cosmetic item' })
  async equip(
    @CurrentCharacter() me: CharacterRef,
    @Param('id') id: string,
    @Body() dto: EquipItemDto,
  ) {
    return this.economy.equip(me.id, id, dto.equipped ?? true);
  }

  @Post('inventory/:id/use')
  @ApiOperation({ summary: 'Use a coupon, energy potion or streak freeze' })
  async use(@CurrentCharacter() me: CharacterRef, @Param('id') id: string) {
    return this.economy.use(me.id, me.userId, id);
  }
}
