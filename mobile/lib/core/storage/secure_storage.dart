import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Thin wrapper around [FlutterSecureStorage] for auth tokens.
///
/// Access/refresh tokens live in the platform keychain / keystore — never in
/// Hive or SharedPreferences.
class SecureStorage {
  SecureStorage([FlutterSecureStorage? storage])
    : _storage =
          storage ??
          const FlutterSecureStorage(
            aOptions: AndroidOptions(encryptedSharedPreferences: true),
            iOptions: IOSOptions(
              accessibility: KeychainAccessibility.first_unlock,
            ),
          );

  final FlutterSecureStorage _storage;

  static const String _kAccessToken = 'lq.access_token';
  static const String _kRefreshToken = 'lq.refresh_token';

  /// Browsers offer encrypted storage only over HTTPS and on localhost. A demo
  /// opened by IP address keeps its session in memory instead.
  final Map<String, String> _memory = {};

  Future<String?> readAccessToken() => _read(_kAccessToken);
  Future<String?> readRefreshToken() => _read(_kRefreshToken);

  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await _write(_kAccessToken, accessToken);
    await _write(_kRefreshToken, refreshToken);
  }

  Future<bool> get hasSession async =>
      (await readRefreshToken())?.isNotEmpty ?? false;

  Future<void> clear() async {
    _memory.clear();
    for (final key in [_kAccessToken, _kRefreshToken]) {
      try {
        await _storage.delete(key: key);
      } catch (_) {
        // Nothing was stored, see [_memory].
      }
    }
  }

  Future<String?> _read(String key) async {
    try {
      return await _storage.read(key: key) ?? _memory[key];
    } catch (_) {
      // Unavailable, or written by a key this device no longer has.
      return _memory[key];
    }
  }

  Future<void> _write(String key, String value) async {
    _memory[key] = value;
    try {
      await _storage.write(key: key, value: value);
    } catch (_) {
      if (!kIsWeb) rethrow;
    }
  }
}
