import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:life_quest/core/network/api_exception.dart';
import 'package:life_quest/core/network/dio_client.dart';
import 'package:life_quest/core/storage/secure_storage.dart';
import 'package:life_quest/core/utils/result.dart';

import '../../support/fake_api.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late SecureStorage storage;
  late FakeApi api;
  late FakeApi refreshApi;
  late DioClient client;
  var signedOut = 0;

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    storage = SecureStorage();
    await storage.saveTokens(accessToken: 'old', refreshToken: 'r1');
    signedOut = 0;
    api = FakeApi(
      (r) => r.headers['Authorization'] == 'Bearer new'
          ? (200, '{"data":{"ok":true},"meta":{}}')
          : (401, '{"statusCode":401,"message":"Unauthorized"}'),
    );
    refreshApi = FakeApi(
      (_) =>
          (200, '{"data":{"accessToken":"new","refreshToken":"r2"},"meta":{}}'),
    );
    client = DioClient(
      secureStorage: storage,
      onUnauthorized: () async => signedOut++,
      dio: Dio()..httpClientAdapter = api,
      refreshDio: Dio()..httpClientAdapter = refreshApi,
    );
  });

  test('unwraps the data envelope', () async {
    await storage.saveTokens(accessToken: 'new', refreshToken: 'r1');
    final res = await client.dio.get<Map<String, dynamic>>('/x');
    expect(res.data, {'ok': true});
  });

  test('refreshes an expired session once for parallel requests', () async {
    final results = await Future.wait([
      for (var i = 0; i < 5; i++) client.dio.get<Map<String, dynamic>>('/x$i'),
    ]);
    expect(results.map((r) => r.data!['ok']), everyElement(isTrue));
    expect(refreshApi.requests, hasLength(1));
    expect(refreshApi.requests.single.data, {'refreshToken': 'r1'});
    expect(await storage.readRefreshToken(), 'r2');
    expect(signedOut, 0);
  });

  test('ends the session when the refresh token is refused', () async {
    refreshApi.respond = (_) =>
        (401, '{"statusCode":401,"message":"Invalid refresh token"}');
    final result = await guardResult(() => client.dio.get<void>('/x'));
    expect(result.errorOrNull?.statusCode, 401);
    expect(signedOut, 1);
  });

  test('keeps the session when the server is unreachable', () async {
    refreshApi.respond = (_) => throw Exception('no network');
    final result = await guardResult(() => client.dio.get<void>('/x'));
    expect(result.errorOrNull?.message, ApiException.offline);
    expect(signedOut, 0);
    expect(await storage.readRefreshToken(), 'r1');
  });

  test('uses the tokens another tab has just received', () async {
    refreshApi.respond = (_) {
      storage.saveTokens(accessToken: 'new', refreshToken: 'r9');
      return (401, '{"statusCode":401,"message":"Invalid refresh token"}');
    };
    final res = await client.dio.get<Map<String, dynamic>>('/x');
    expect(res.data, {'ok': true});
    expect(signedOut, 0);
  });

  test('exposes the server message and joins validation errors', () async {
    api.respond = (_) => (409, fixture('error-conflict'));
    var result = await guardResult(() => client.dio.post<void>('/x'));
    expect(result.errorOrNull?.message, 'Quest already completed this period');
    api.respond = (_) => (400, fixture('error-validation'));
    result = await guardResult(() => client.dio.post<void>('/x'));
    expect(result.errorOrNull?.message, contains('email'));
  });
}
