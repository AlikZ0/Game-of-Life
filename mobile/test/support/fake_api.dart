import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';

String fixture(String name) =>
    File('test/fixtures/api/$name.json').readAsStringSync();

typedef FakeResponse = (int status, String body);

/// Answers requests without a network. Paths are relative to the API base.
class FakeApi implements HttpClientAdapter {
  FakeApi(this.respond);

  /// Serves the demo account's responses from the fixtures.
  factory FakeApi.demo() => FakeApi((request) {
    final path = request.path.replaceAll(RegExp(r'/c[a-z0-9]{24}'), '/:id');
    final name = _demo['${request.method} $path'];
    return name == null
        ? (404, '{"statusCode":404,"message":"No fixture for $path"}')
        : (200, fixture(name));
  });

  static const _demo = {
    'POST /auth/login': 'login',
    'GET /auth/me': 'me',
    'GET /characters/me': 'character',
    'GET /quests': 'quests',
    'POST /quests/:id/complete': 'complete',
    'GET /bosses': 'bosses',
    'GET /bosses/:id': 'boss',
    'GET /skills': 'skills',
    'GET /skills/heatmap': 'heatmap',
    'GET /skills/programming/history': 'skill-history',
    'GET /streaks/me': 'streak',
    'GET /shop': 'shop',
    'POST /shop/:id/redeem': 'redeem',
    'GET /inventory': 'inventory',
    'GET /achievements': 'achievements',
    'GET /battle-pass/current': 'battle-pass',
    'POST /battle-pass/claim/5': 'claim',
    'GET /subscription': 'subscription',
    'GET /guilds': 'guilds',
    'GET /guilds/me': 'guild-me',
    'GET /guilds/:id/messages': 'guild-messages',
    'GET /pvp': 'pvp',
    'GET /stats/dashboard': 'dashboard',
    'GET /stats/xp-series': 'xp-series',
    'GET /stats/life-balance': 'life-balance',
    'GET /ai-coach/analyze': 'coach',
  };

  /// Throw to simulate a broken connection.
  FakeResponse Function(RequestOptions request) respond;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final (status, body) = respond(options);
    return ResponseBody.fromBytes(
      utf8.encode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
