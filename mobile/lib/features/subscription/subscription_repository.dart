import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/di.dart';
import '../../core/network/api_endpoints.dart';
import '../../core/network/api_exception.dart';
import '../../core/utils/result.dart';

class Subscription {
  const Subscription({
    required this.isPremium,
    required this.provider,
    required this.renewsAt,
    required this.cancelled,
  });

  factory Subscription.fromJson(Map<String, dynamic> json) => Subscription(
    isPremium: json['tier'] == 'PREMIUM',
    provider: json['provider'] as String?,
    renewsAt: DateTime.tryParse(json['currentPeriodEnd'] as String? ?? ''),
    cancelled: json['cancelAtPeriodEnd'] as bool? ?? false,
  );

  final bool isPremium;
  final String? provider; // STRIPE | APPLE_IAP | GOOGLE_PLAY
  final DateTime? renewsAt;

  /// Premium until [renewsAt], then it ends.
  final bool cancelled;

  bool get canCancelHere => isPremium && provider == 'STRIPE' && !cancelled;
}

class SubscriptionRepository {
  const SubscriptionRepository(this._dio);
  final Dio _dio;

  Future<Result<Subscription>> get() => guardResult(() async {
    final res = await _dio.get<Map<String, dynamic>>(ApiEndpoints.subscription);
    return Subscription.fromJson(res.data!);
  });

  /// The address of the hosted payment page.
  Future<Result<Uri>> checkout() => guardResult(() async {
    final res = await _dio.post<Map<String, dynamic>>(ApiEndpoints.checkout);
    final url = res.data!['url'] as String?;
    if (url == null) {
      throw const ApiException(message: 'Billing is not configured');
    }
    return Uri.parse(url);
  });

  Future<Result<void>> cancel() =>
      guardResult(() => _dio.post<void>(ApiEndpoints.cancelSubscription));

  /// Turns a store purchase into Premium. [provider] is `APPLE_IAP` or
  /// `GOOGLE_PLAY`.
  Future<Result<void>> redeem(String provider, String receipt) => guardResult(
    () => _dio.post<void>(
      ApiEndpoints.storePurchase,
      data: {'provider': provider, 'receipt': receipt},
    ),
  );
}

final subscriptionRepositoryProvider = Provider<SubscriptionRepository>(
  (ref) => SubscriptionRepository(ref.watch(dioProvider)),
);

final subscriptionProvider = FutureProvider<Subscription>((ref) async {
  final result = await ref.watch(subscriptionRepositoryProvider).get();
  return result.fold(onSuccess: (s) => s, onFailure: (e) => throw e);
});
