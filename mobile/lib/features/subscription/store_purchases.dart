import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:in_app_purchase_storekit/in_app_purchase_storekit.dart';

import '../../core/config/env.dart';
import '../../core/network/api_exception.dart';
import 'subscription_repository.dart';

/// Premium through the App Store and Google Play.
///
/// The store reports a purchase on a stream, possibly after a restart, and
/// keeps repeating it until it is completed. It is completed only once the
/// server has verified the receipt, so a paid purchase can't get lost.
class StorePurchases {
  StorePurchases(this._repository, this._onChange) {
    if (!supported) return;
    _subscription = _store.purchaseStream.listen(
      _onPurchases,
      onError: (Object e) => _errors.add(e),
    );
  }

  /// Apps from the stores have to sell digital goods through them.
  static bool get supported => !kIsWeb && (_isIos || _isAndroid);
  static bool get _isIos => defaultTargetPlatform == TargetPlatform.iOS;
  static bool get _isAndroid => defaultTargetPlatform == TargetPlatform.android;

  /// Call once at start, before anything touches the store. The server
  /// verifies classic App Store receipts, which StoreKit 2 does not provide.
  static Future<void> init() async {
    if (supported && _isIos) {
      // ignore: deprecated_member_use
      await InAppPurchaseStoreKitPlatform.enableStoreKit1();
    }
  }

  final SubscriptionRepository _repository;
  final void Function() _onChange;
  final _errors = StreamController<Object>.broadcast();
  StreamSubscription<List<PurchaseDetails>>? _subscription;

  InAppPurchase get _store => InAppPurchase.instance;

  Stream<Object> get errors => _errors.stream;

  Future<List<ProductDetails>> products() async {
    final ids = {
      for (final id in Env.iapProductIds.split(','))
        if (id.trim().isNotEmpty) id.trim(),
    };
    if (!supported || ids.isEmpty || !await _store.isAvailable()) return [];
    final response = await _store.queryProductDetails(ids);
    return response.productDetails
      ..sort((a, b) => a.rawPrice.compareTo(b.rawPrice));
  }

  Future<void> buy(ProductDetails product) => _store.buyNonConsumable(
    purchaseParam: PurchaseParam(productDetails: product),
  );

  Future<void> restore() => _store.restorePurchases();

  Future<void> _onPurchases(List<PurchaseDetails> purchases) async {
    for (final purchase in purchases) {
      switch (purchase.status) {
        case PurchaseStatus.pending:
          break;
        case PurchaseStatus.canceled:
          await _complete(purchase);
        case PurchaseStatus.error:
          _errors.add(
            ApiException(message: purchase.error?.message ?? 'Purchase failed'),
          );
          await _complete(purchase);
        case PurchaseStatus.purchased || PurchaseStatus.restored:
          final token = purchase.verificationData.serverVerificationData;
          final result = await _repository.redeem(
            _isIos ? 'APPLE_IAP' : 'GOOGLE_PLAY',
            _isIos
                ? token
                : jsonEncode({
                    'productId': purchase.productID,
                    'purchaseToken': token,
                  }),
          );
          await result.fold(
            onSuccess: (_) async {
              await _complete(purchase);
              _onChange();
            },
            onFailure: (e) async => _errors.add(e),
          );
      }
    }
  }

  Future<void> _complete(PurchaseDetails purchase) async {
    if (purchase.pendingCompletePurchase) {
      await _store.completePurchase(purchase);
    }
  }

  void dispose() {
    unawaited(_subscription?.cancel());
    unawaited(_errors.close());
  }
}

final storePurchasesProvider = Provider<StorePurchases>((ref) {
  final purchases = StorePurchases(
    ref.watch(subscriptionRepositoryProvider),
    () => ref.invalidate(subscriptionProvider),
  );
  ref.onDispose(purchases.dispose);
  return purchases;
});

/// Subscription plans with prices in the user's currency, from the store.
final storeProductsProvider = FutureProvider.autoDispose<List<ProductDetails>>(
  (ref) => ref.watch(storePurchasesProvider).products(),
);
