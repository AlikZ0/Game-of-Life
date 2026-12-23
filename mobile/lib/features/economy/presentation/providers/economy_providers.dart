import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/config/di.dart';
import '../../data/datasources/economy_remote_datasource.dart';
import '../../data/repositories_impl/economy_repository_impl.dart';
import '../../domain/entities/inventory_item.dart';
import '../../domain/entities/shop_reward.dart';
import '../../domain/repositories/economy_repository.dart';

final economyRemoteDataSourceProvider = Provider<EconomyRemoteDataSource>(
  (ref) => EconomyRemoteDataSource(ref.watch(dioProvider)),
);

final economyRepositoryProvider = Provider<EconomyRepository>(
  (ref) => EconomyRepositoryImpl(ref.watch(economyRemoteDataSourceProvider)),
);

final inventoryProvider = FutureProvider<List<InventoryItem>>((ref) async {
  final result = await ref.watch(economyRepositoryProvider).getInventory();
  return result.fold(onSuccess: (i) => i, onFailure: (e) => throw e);
});

final shopRewardsProvider = FutureProvider<List<ShopReward>>((ref) async {
  final result = await ref.watch(economyRepositoryProvider).getShopRewards();
  return result.fold(onSuccess: (r) => r, onFailure: (e) => throw e);
});
