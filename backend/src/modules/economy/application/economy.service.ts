import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GoldLedgerEntry,
  InventoryItem,
  ItemType,
  LedgerReason,
  Prisma,
} from '@prisma/client';
import {
  PaginatedResult,
  PaginationQueryDto,
  paginate,
} from '../../../common/dto/pagination.dto';
import { lockCharacter } from '../../../infra/prisma/locks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { CharacterService } from '../../character/application/character.service';
import { currentEnergy } from '../../gamification/domain/energy';
import { StreaksService } from '../../streaks/application/streaks.service';
import { CreateShopRewardDto } from './dto/economy.dto';

const MAX_ACTIVE_REWARDS = 100;
const MAX_INVENTORY = 500;
const POTION_ENERGY = 50;

/** Item types that can be worn; one item of each type at a time. */
const EQUIPPABLE: ItemType[] = [
  ItemType.COSMETIC_AVATAR,
  ItemType.COSMETIC_THEME,
  ItemType.COSMETIC_FRAME,
  ItemType.TITLE,
];

@Injectable()
export class EconomyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly characters: CharacterService,
    private readonly streaks: StreaksService,
  ) {}

  // ── Shop ────────────────────────────────────────────────
  listShop(characterId: string) {
    return this.prisma.shopReward.findMany({
      where: { characterId, isActive: true },
      orderBy: { goldCost: 'asc' },
    });
  }

  async createReward(characterId: string, dto: CreateShopRewardDto) {
    const active = await this.prisma.shopReward.count({
      where: { characterId, isActive: true },
    });
    if (active >= MAX_ACTIVE_REWARDS) {
      throw new BadRequestException('Too many shop rewards');
    }
    return this.prisma.shopReward.create({
      data: {
        characterId,
        title: dto.title,
        description: dto.description,
        goldCost: dto.goldCost,
        stock: dto.stock ?? null,
      },
    });
  }

  async deleteReward(characterId: string, id: string) {
    const reward = await this.prisma.shopReward.findUnique({ where: { id } });
    if (!reward || reward.characterId !== characterId) {
      throw new NotFoundException('Reward not found');
    }
    await this.prisma.shopReward.update({
      where: { id },
      data: { isActive: false },
    });
  }

  /**
   * Redeem a shop reward: atomically debit gold (with a ledger entry), decrement
   * stock, and mint a coupon into the inventory. Rejects if the character can't
   * afford it or the reward is out of stock.
   */
  async redeem(characterId: string, rewardId: string) {
    return this.prisma.$transaction(async (tx) => {
      // The character lock also serialises redemptions of its own rewards.
      if (!(await lockCharacter(tx, characterId))) {
        throw new NotFoundException('Character not found');
      }
      const reward = await tx.shopReward.findUnique({
        where: { id: rewardId },
      });
      if (!reward || reward.characterId !== characterId || !reward.isActive) {
        throw new NotFoundException('Reward not found');
      }
      if (reward.stock !== null && reward.stock <= 0) {
        throw new BadRequestException('Reward out of stock');
      }
      const goldBalance = await this.characters.spendGold(tx, {
        characterId,
        amount: reward.goldCost,
        reason: LedgerReason.SHOP_PURCHASE,
        refId: reward.id,
      });
      await tx.shopReward.update({
        where: { id: reward.id },
        data: {
          timesRedeemed: { increment: 1 },
          stock: reward.stock !== null ? { decrement: 1 } : undefined,
        },
      });
      const coupon = await tx.inventoryItem.create({
        data: {
          characterId,
          itemType: ItemType.REWARD_COUPON,
          refKey: reward.id,
          name: reward.title,
          metadata: { redeemedAt: new Date().toISOString() },
        },
      });
      return { coupon, goldBalance };
    });
  }

  // ── Inventory ───────────────────────────────────────────
  listInventory(characterId: string) {
    return this.prisma.inventoryItem.findMany({
      where: { characterId },
      orderBy: { acquiredAt: 'desc' },
      take: MAX_INVENTORY,
    });
  }

  /** Wear or take off a cosmetic; wearing replaces the item of that type. */
  async equip(characterId: string, itemId: string, equipped: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await lockCharacter(tx, characterId);
      const item = await this.ownItem(tx, characterId, itemId);
      if (!EQUIPPABLE.includes(item.itemType)) {
        throw new BadRequestException('This item cannot be equipped');
      }
      if (equipped) {
        await tx.inventoryItem.updateMany({
          where: { characterId, itemType: item.itemType, equipped: true },
          data: { equipped: false },
        });
      }
      if (item.itemType === ItemType.TITLE) {
        await tx.character.update({
          where: { id: characterId },
          data: { activeTitle: equipped ? item.name : null },
        });
      }
      return tx.inventoryItem.update({
        where: { id: itemId },
        data: { equipped },
      });
    });
  }

  /** Use up a coupon, an energy potion or a streak freeze. */
  async use(characterId: string, userId: string, itemId: string) {
    const freezeCap = await this.streaks.freezeCap(userId);
    return this.prisma.$transaction(async (tx) => {
      const character = await lockCharacter(tx, characterId);
      if (!character) throw new NotFoundException('Character not found');
      const item = await this.ownItem(tx, characterId, itemId);

      switch (item.itemType) {
        case ItemType.REWARD_COUPON:
          break;
        case ItemType.CONSUMABLE_ENERGY_POTION:
          await tx.character.update({
            where: { id: characterId },
            data: {
              energy: Math.min(
                character.maxEnergy,
                currentEnergy(character) + POTION_ENERGY,
              ),
              energyUpdatedAt: new Date(),
            },
          });
          break;
        case ItemType.CONSUMABLE_STREAK_FREEZE:
          await this.streaks.addFreeze(tx, characterId, freezeCap);
          break;
        default:
          throw new BadRequestException('This item cannot be used');
      }

      if (item.quantity > 1) {
        await tx.inventoryItem.update({
          where: { id: item.id },
          data: { quantity: { decrement: 1 } },
        });
      } else {
        await tx.inventoryItem.delete({ where: { id: item.id } });
      }
      return { used: item.name, remaining: item.quantity - 1 };
    });
  }

  private async ownItem(
    tx: Prisma.TransactionClient,
    characterId: string,
    itemId: string,
  ): Promise<InventoryItem> {
    const item = await tx.inventoryItem.findUnique({ where: { id: itemId } });
    if (!item || item.characterId !== characterId) {
      throw new NotFoundException('Item not found');
    }
    return item;
  }

  // ── Gold ledger ─────────────────────────────────────────
  /** Paginated, newest-first history of the character's gold movements. */
  async ledger(
    characterId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<GoldLedgerEntry>> {
    const [items, total] = await Promise.all([
      this.prisma.goldLedgerEntry.findMany({
        where: { characterId },
        orderBy: { createdAt: 'desc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.goldLedgerEntry.count({ where: { characterId } }),
    ]);
    return paginate(items, total, query);
  }
}
