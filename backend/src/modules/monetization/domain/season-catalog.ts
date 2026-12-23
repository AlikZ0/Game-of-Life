import { ItemType } from '@prisma/client';

/** Shape stored in BattlePassTier.freeReward / premiumReward JSON columns. */
export interface TierReward {
  type: 'xp' | 'gold' | 'item';
  amount: number;
  /** For items only. */
  itemType?: ItemType;
  refKey?: string;
  name?: string;
}

export interface SeasonTier {
  tier: number;
  xpRequired: number;
  freeReward: TierReward;
  premiumReward: TierReward;
}

export const SEASON_TIERS = 30;

const COSMETICS: [ItemType, string, string][] = [
  [ItemType.COSMETIC_THEME, 'theme_aurora', 'Aurora Theme'],
  [ItemType.TITLE, 'title_pathfinder', 'Pathfinder'],
  [ItemType.COSMETIC_FRAME, 'frame_ember', 'Ember Frame'],
  [ItemType.COSMETIC_AVATAR, 'avatar_phoenix', 'Phoenix Avatar'],
  [ItemType.TITLE, 'title_unbroken', 'Unbroken'],
  [ItemType.COSMETIC_THEME, 'theme_obsidian', 'Obsidian Theme'],
  [ItemType.COSMETIC_FRAME, 'frame_starlight', 'Starlight Frame'],
  [ItemType.COSMETIC_AVATAR, 'avatar_dragon', 'Dragon Avatar'],
  [ItemType.TITLE, 'title_season_champion', 'Season Champion'],
  [ItemType.COSMETIC_FRAME, 'frame_legend', 'Legend Frame'],
];

const item = (
  itemType: ItemType,
  refKey: string,
  name: string,
): TierReward => ({ type: 'item', amount: 1, itemType, refKey, name });

/**
 * The tier ladder. Season XP requirements grow super-linearly. The premium
 * track holds cosmetics and conveniences only: gold and XP are never sold.
 */
export function seasonTiers(): SeasonTier[] {
  return Array.from({ length: SEASON_TIERS }, (_, i) => {
    const tier = i + 1;
    let premiumReward: TierReward;
    if (tier % 3 === 0) {
      premiumReward = item(...COSMETICS[tier / 3 - 1]);
    } else if (tier % 3 === 1) {
      premiumReward = item(
        ItemType.CONSUMABLE_ENERGY_POTION,
        'energy_potion',
        'Energy Potion',
      );
    } else {
      premiumReward = item(
        ItemType.CONSUMABLE_STREAK_FREEZE,
        'streak_freeze',
        'Streak Freeze',
      );
    }
    return {
      tier,
      xpRequired: Math.floor(100 * Math.pow(tier, 1.4)),
      freeReward:
        tier % 5 === 0
          ? { type: 'gold', amount: 20 * tier }
          : { type: 'xp', amount: 10 * tier },
      premiumReward,
    };
  });
}

/** The calendar quarter around `at`: seasons follow each other without gaps. */
export function quarterSeason(at: Date): {
  id: string;
  name: string;
  startAt: Date;
  endAt: Date;
} {
  const year = at.getUTCFullYear();
  const quarter = Math.floor(at.getUTCMonth() / 3);
  return {
    id: `season_${year}_q${quarter + 1}`,
    name: `${['Winter', 'Spring', 'Summer', 'Autumn'][quarter]} Season ${year}`,
    startAt: new Date(Date.UTC(year, quarter * 3, 1)),
    endAt: new Date(Date.UTC(year, quarter * 3 + 3, 1)),
  };
}
