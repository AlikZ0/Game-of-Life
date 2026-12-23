import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../config/env.dart';
import '../storage/secure_storage.dart';
import 'api_endpoints.dart';
import 'api_exception.dart';

/// Signal used to force a global sign-out when refresh ultimately fails.
typedef OnUnauthorized = Future<void> Function();

/// Configures a [Dio] instance with:
///  - base URL / timeouts from [Env]
///  - a bearer-token interceptor
///  - unwrapping of the API's `{ data, meta }` envelope
///  - transparent access-token refresh on 401 (single-flight)
///  - normalized [ApiException] error mapping
class DioClient {
  DioClient({
    required SecureStorage secureStorage,
    OnUnauthorized? onUnauthorized,
    Dio? dio,
    Dio? refreshDio,
  }) : _secureStorage = secureStorage,
       _onUnauthorized = onUnauthorized,
       _dio = dio ?? Dio(_options),
       _refreshDio = refreshDio ?? Dio(_options) {
    _refreshDio.interceptors.add(InterceptorsWrapper(onResponse: _unwrap));
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: _onRequest,
        onResponse: _unwrap,
        onError: _onError,
      ),
    );
    if (Env.enableLogging && kDebugMode) {
      _dio.interceptors.add(
        LogInterceptor(
          requestHeader: false,
          responseHeader: false,
          logPrint: (o) => debugPrint(o.toString()),
        ),
      );
    }
  }

  static BaseOptions get _options => BaseOptions(
    baseUrl: Env.apiBaseUrl,
    connectTimeout: Env.connectTimeout,
    receiveTimeout: Env.receiveTimeout,
    contentType: 'application/json',
    responseType: ResponseType.json,
  );

  final SecureStorage _secureStorage;
  final OnUnauthorized? _onUnauthorized;
  final Dio _dio;

  /// A separate Dio used exclusively for the refresh call so it can never
  /// recurse back into the 401 handler.
  final Dio _refreshDio;

  Future<String?>? _refreshInFlight;

  Dio get dio => _dio;

  void close() {
    _dio.close();
    _refreshDio.close();
  }

  /// Successful responses arrive as `{ data, meta }`; data sources only ever
  /// see `data`.
  static void _unwrap(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    final body = response.data;
    if (body is Map && body.containsKey('data') && body.containsKey('meta')) {
      response.data = body['data'];
    }
    handler.next(response);
  }

  Future<void> _onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    if (options.extra['skipAuth'] != true) {
      final token = await _secureStorage.readAccessToken();
      if (token != null && token.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer $token';
      }
    }
    handler.next(options);
  }

  Future<void> _onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final options = err.requestOptions;
    var error = err;
    if (err.response?.statusCode == 401 &&
        options.extra['retried'] != true &&
        options.extra['skipAuth'] != true) {
      try {
        final token = await refreshAccessToken();
        if (token != null) {
          options.extra['retried'] = true;
          return handler.resolve(await _dio.fetch<dynamic>(options));
        }
      } on DioException catch (e) {
        error = e;
      }
    }
    handler.reject(error.copyWith(error: ApiException.fromDio(error)));
  }

  /// An access token that is good for at least another half a minute, or null
  /// without a session. For connections that authenticate once, e.g. sockets.
  Future<String?> freshAccessToken() async {
    final token = await _secureStorage.readAccessToken();
    if (token == null || token.isEmpty) return null;
    final expiry = _expiryOf(token);
    final soon = DateTime.now().add(const Duration(seconds: 30));
    if (expiry != null && expiry.isAfter(soon)) return token;
    return refreshAccessToken();
  }

  /// Exchanges the refresh token for a new pair. Concurrent callers share one
  /// call. Returns null once the session is over; throws if the server can't be
  /// reached, which must not sign the user out.
  Future<String?> refreshAccessToken() => _refreshInFlight ??= _performRefresh()
      .whenComplete(() => _refreshInFlight = null);

  Future<String?> _performRefresh() async {
    final refreshToken = await _secureStorage.readRefreshToken();
    if (refreshToken == null || refreshToken.isEmpty) {
      await _onUnauthorized?.call();
      return null;
    }
    try {
      final res = await _refreshDio.post<Map<String, dynamic>>(
        ApiEndpoints.refresh,
        data: {'refreshToken': refreshToken},
      );
      final access = res.data!['accessToken'] as String;
      await _secureStorage.saveTokens(
        accessToken: access,
        refreshToken: res.data!['refreshToken'] as String,
      );
      return access;
    } on DioException catch (e) {
      if (e.response?.statusCode != 401) rethrow;
      // Another browser tab may have refreshed first; its tokens are ours too.
      final current = await _secureStorage.readRefreshToken();
      if (current != null && current != refreshToken) {
        return _secureStorage.readAccessToken();
      }
      await _onUnauthorized?.call();
      return null;
    }
  }

  static DateTime? _expiryOf(String jwt) {
    try {
      final payload = jwt.split('.')[1];
      final json =
          jsonDecode(
                utf8.decode(base64Url.decode(base64Url.normalize(payload))),
              )
              as Map<String, dynamic>;
      return DateTime.fromMillisecondsSinceEpoch((json['exp'] as int) * 1000);
    } catch (_) {
      return null;
    }
  }
}
