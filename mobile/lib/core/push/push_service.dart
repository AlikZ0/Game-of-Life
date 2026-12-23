import 'dart:async';

import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/di.dart';
import '../config/env.dart';
import '../network/api_endpoints.dart';
import '../network/api_exception.dart';
import '../storage/local_store.dart';

/// Quest reminders through Firebase. The server sends them at 18:00 in the
/// player's time zone; this class only registers the device.
///
/// Does nothing unless the build has Firebase keys, see [Env.pushConfigured].
class PushService {
  PushService(this._dio, this._store);

  final Dio _dio;
  final LocalStore _store;

  static StreamSubscription<String>? _tokenChanges;

  bool get enabled => _store.pushEnabled;

  Future<FirebaseMessaging> _messaging() async {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp(
        options: const FirebaseOptions(
          apiKey: Env.firebaseApiKey,
          appId: Env.firebaseAppId,
          messagingSenderId: Env.firebaseSenderId,
          projectId: Env.firebaseProjectId,
        ),
      );
    }
    return FirebaseMessaging.instance;
  }

  /// Asks for permission and registers this device. Returns false if the user
  /// has not allowed notifications.
  Future<bool> enable() async {
    final messaging = await _messaging();
    final settings = await messaging.requestPermission();
    if (settings.authorizationStatus == AuthorizationStatus.denied) {
      return false;
    }
    await _register(await messaging.getToken());
    await _tokenChanges?.cancel();
    _tokenChanges = messaging.onTokenRefresh.listen(_register);
    await _store.setPushEnabled(true);
    return true;
  }

  Future<void> disable() async {
    await _store.setPushEnabled(false);
    await _unregister();
  }

  /// Registers again after a sign-in or an app start, if it was on.
  Future<void> restore() async {
    if (!Env.pushConfigured || !enabled) return;
    try {
      await enable();
    } catch (_) {
      // Next start will try again.
    }
  }

  /// Before signing out: this device must not get reminders of that account.
  Future<void> detach() async {
    if (!Env.pushConfigured || !enabled) return;
    try {
      await _unregister();
    } catch (_) {
      // Offline. The server drops tokens that stop working.
    }
  }

  Future<void> _register(String? token) async {
    if (token == null) {
      throw const ApiException(message: 'No push token');
    }
    final platform = defaultTargetPlatform == TargetPlatform.iOS
        ? 'ios'
        : 'android';
    await _dio.post<void>(
      ApiEndpoints.notificationsToken,
      data: {'fcmToken': token, 'platform': platform},
    );
  }

  Future<void> _unregister() async {
    await _tokenChanges?.cancel();
    _tokenChanges = null;
    final messaging = await _messaging();
    final token = await messaging.getToken();
    if (token == null) return;
    await _dio.delete<void>(
      ApiEndpoints.notificationsToken,
      data: {'fcmToken': token},
    );
    await messaging.deleteToken();
  }
}

final pushServiceProvider = Provider<PushService>(
  (ref) => PushService(ref.watch(dioProvider), ref.watch(localStoreProvider)),
);
