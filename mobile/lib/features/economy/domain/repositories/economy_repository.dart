import '../../../../core/utils/result.dart';
import '../entities/inventory_item.dart';
import '../entities/shop_reward.dart';

abstract interface class EconomyRepository {
  Future<Result<List<InventoryItem>>> getInventory();
  Future<Result<List<ShopReward>>> getShopRewards();

  /// Redeems a reward; resolves with the new gold balance.
  Future<Result<int>> redeemReward(String rewardId);

  Future<Result<void>> createReward({
    required String title,
    required int goldCost,
    int? stock,
  });
  Future<Result<void>> deleteReward(String rewardId);

  /// Wears or takes off a cosmetic or title.
  Future<Result<void>> equip(String itemId, {required bool equipped});

  /// Uses up a consumable or a redeemed reward coupon.
  Future<Result<void>> use(String itemId);
}
