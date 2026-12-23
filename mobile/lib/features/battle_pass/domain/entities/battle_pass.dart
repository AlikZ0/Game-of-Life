/// Domain entities for the battle pass. Mirror Prisma `Season`,
/// `BattlePassTier`, and `BattlePassProgress`.
class BattlePass {
  const BattlePass({
    required this.seasonId,
    required this.seasonName,
    required this.endAt,
    required this.currentTier,
    required this.xp,
    required this.isPremium,
    required this.claimedTiers,
    required this.claimedPremiumTiers,
    required this.tiers,
  });

  final String seasonId; // e.g. season_2026_q4
  final String seasonName;
  final DateTime endAt;
  final int currentTier;
  final int xp;
  final bool isPremium;
  final List<int> claimedTiers;
  final List<int> claimedPremiumTiers;
  final List<BattlePassTier> tiers;

  /// Whether a reached tier still holds something for this player. Premium
  /// rewards of tiers claimed earlier wait for whoever upgrades later.
  bool canClaim(int tier) =>
      currentTier >= tier &&
      (!claimedTiers.contains(tier) ||
          isPremium && !claimedPremiumTiers.contains(tier));
}

class BattlePassTier {
  const BattlePassTier({
    required this.tier,
    required this.xpRequired,
    this.freeReward,
    this.premiumReward,
  });

  final int tier;
  final int xpRequired;
  final TierReward? freeReward;
  final TierReward? premiumReward;
}

class TierReward {
  const TierReward({
    required this.type,
    required this.amount,
    required this.refKey,
    required this.name,
  });

  final String type; // xp | gold | item
  final int amount;
  final String refKey;
  final String name;
}
