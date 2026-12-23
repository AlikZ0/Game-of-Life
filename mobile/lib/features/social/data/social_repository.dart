import 'package:dio/dio.dart';

import '../../../core/network/api_endpoints.dart';
import '../../../core/utils/result.dart';
import '../domain/entities/guild.dart';
import '../domain/entities/pvp_challenge.dart';

/// Guilds and duels.
class SocialRepository {
  const SocialRepository(this._dio);
  final Dio _dio;

  // ── Guilds ────────────────────────────────────────────────────────────────

  /// The player's guild with members and missions, or null.
  Future<Result<Guild?>> myGuild() => guardResult(() async {
    final res = await _dio.get<Map<String, dynamic>?>(ApiEndpoints.myGuild);
    final data = res.data;
    return data == null ? null : Guild.fromJson(data);
  });

  /// Public guilds, the strongest first.
  Future<Result<List<Guild>>> topGuilds({String search = ''}) => guardResult(
    () async {
      final res = await _dio.get<Map<String, dynamic>>(
        ApiEndpoints.guilds,
        queryParameters: {if (search.isNotEmpty) 'search': search, 'limit': 50},
      );
      return [
        for (final g in res.data!['items'] as List<dynamic>)
          Guild.fromJson(g as Map<String, dynamic>),
      ];
    },
  );

  Future<Result<void>> createGuild({
    required String name,
    required String tag,
    String description = '',
    required bool isPublic,
  }) => guardResult(
    () => _dio.post<void>(
      ApiEndpoints.guilds,
      data: {
        'name': name,
        'tag': tag,
        'description': description,
        'isPublic': isPublic,
      },
    ),
  );

  Future<Result<void>> joinGuild(String id) =>
      guardResult(() => _dio.post<void>(ApiEndpoints.joinGuild(id)));

  Future<Result<void>> joinByCode(String code) => guardResult(
    () => _dio.post<void>(
      ApiEndpoints.joinGuildByCode,
      data: {'inviteCode': code},
    ),
  );

  Future<Result<void>> leaveGuild(String id) =>
      guardResult(() => _dio.post<void>(ApiEndpoints.leaveGuild(id)));

  Future<Result<void>> createMission(
    String guildId, {
    required String title,
    required String metric,
    required int target,
  }) => guardResult(
    () => _dio.post<void>(
      ApiEndpoints.guildMissions(guildId),
      data: {'title': title, 'metric': metric, 'targetValue': target},
    ),
  );

  Future<Result<List<GuildMessage>>> messages(String guildId) =>
      guardResult(() async {
        final res = await _dio.get<List<dynamic>>(
          ApiEndpoints.guildMessages(guildId),
        );
        return [
          for (final m in res.data!)
            GuildMessage.fromJson(m as Map<String, dynamic>),
        ];
      });

  Future<Result<GuildMessage>> sendMessage(String guildId, String body) =>
      guardResult(() async {
        final res = await _dio.post<Map<String, dynamic>>(
          ApiEndpoints.guildMessages(guildId),
          data: {'body': body},
        );
        return GuildMessage.fromJson(res.data!);
      });

  // ── Duels ─────────────────────────────────────────────────────────────────

  Future<Result<List<PvpChallenge>>> challenges() => guardResult(() async {
    final res = await _dio.get<List<dynamic>>(ApiEndpoints.pvpChallenges);
    return [
      for (final c in res.data!)
        PvpChallenge.fromJson(c as Map<String, dynamic>),
    ];
  });

  Future<Result<void>> challenge(String opponentId, String metric) =>
      guardResult(
        () => _dio.post<void>(
          ApiEndpoints.pvpChallenges,
          data: {'opponentId': opponentId, 'metric': metric},
        ),
      );

  Future<Result<void>> accept(String id) =>
      guardResult(() => _dio.post<void>(ApiEndpoints.acceptPvp(id)));

  /// Turns a challenge down, or takes back one's own.
  Future<Result<void>> decline(String id) =>
      guardResult(() => _dio.post<void>(ApiEndpoints.declinePvp(id)));
}
