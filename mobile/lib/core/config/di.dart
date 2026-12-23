import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../network/dio_client.dart';
import '../storage/local_store.dart';
import '../storage/secure_storage.dart';

/// ── Infrastructure providers ────────────────────────────────────────────────
///
/// These are the composition root of the app. Feature repositories read [dioProvider]
/// and datasources, keeping construction wiring in one place.

/// Overridden in `main.dart` after [LocalStore.init] completes.
final localStoreProvider = Provider<LocalStore>(
  (ref) => throw UnimplementedError(
    'localStoreProvider must be overridden in ProviderScope',
  ),
);

final secureStorageProvider = Provider<SecureStorage>((ref) => SecureStorage());

/// Emits when a session becomes invalid (refresh failed). The auth controller
/// listens to force a logout + redirect.
final unauthorizedSignalProvider = StateProvider<int>((ref) => 0);

/// Changes on every sign-in and sign-out. The API client depends on it, and all
/// repositories and screen data depend on the client, so one account's data can
/// never show up under another.
final sessionProvider = StateProvider<int>((ref) => 0);

final dioClientProvider = Provider<DioClient>((ref) {
  ref.watch(sessionProvider);
  final signal = ref.read(unauthorizedSignalProvider.notifier);
  var alive = true;
  final client = DioClient(
    secureStorage: ref.watch(secureStorageProvider),
    onUnauthorized: () async {
      if (alive) signal.state++;
    },
  );
  ref.onDispose(() {
    alive = false;
    client.close();
  });
  return client;
});

final dioProvider = Provider<Dio>((ref) => ref.watch(dioClientProvider).dio);
