import 'package:dio/dio.dart';

import '../../../../core/network/api_endpoints.dart';
import '../models/economy_models.dart';

class EconomyRemoteDataSource {
  const EconomyRemoteDataSource(this._dio);
  final Dio _dio;

  Future<List<InventoryItemModel>> inventory() async {
    final res = await _dio.get<List<dynamic>>(ApiEndpoints.inventory);
    final items = res.data!;
    return items
        .map((e) => InventoryItemModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<ShopRewardModel>> shop() async {
    final res = await _dio.get<List<dynamic>>(ApiEndpoints.shop);
    final items = res.data!;
    return items
        .map((e) => ShopRewardModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<void> createReward(Map<String, dynamic> body) =>
      _dio.post<void>(ApiEndpoints.shop, data: body);

  Future<void> deleteReward(String id) =>
      _dio.delete<void>(ApiEndpoints.deleteReward(id));

  /// Redeems a shop reward and returns the character's new gold balance.
  Future<int> redeem(String rewardId) async {
    final res = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.redeemReward(rewardId),
    );
    return (res.data!['goldBalance'] as num).toInt();
  }

  Future<void> equip(String itemId, bool equipped) => _dio.post<void>(
    ApiEndpoints.equipItem(itemId),
    data: {'equipped': equipped},
  );

  Future<void> use(String itemId) =>
      _dio.post<void>(ApiEndpoints.useItem(itemId));
}
