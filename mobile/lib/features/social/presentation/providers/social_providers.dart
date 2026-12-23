import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/config/di.dart';
import '../../../../core/realtime/realtime_client.dart';
import '../../data/social_repository.dart';
import '../../domain/entities/guild.dart';
import '../../domain/entities/pvp_challenge.dart';

final socialRepositoryProvider = Provider<SocialRepository>(
  (ref) => SocialRepository(ref.watch(dioProvider)),
);

/// The authenticated character's guild; null when they are not in one.
final myGuildProvider = FutureProvider<Guild?>((ref) async {
  final result = await ref.watch(socialRepositoryProvider).myGuild();
  return result.fold(onSuccess: (g) => g, onFailure: (e) => throw e);
});

/// Public guilds by strength, filtered by a name or tag search.
final topGuildsProvider = FutureProvider.autoDispose
    .family<List<Guild>, String>((ref, search) async {
      final result = await ref
          .watch(socialRepositoryProvider)
          .topGuilds(search: search);
      return result.fold(onSuccess: (g) => g, onFailure: (e) => throw e);
    });

/// The player's duels: pending, active and recently finished.
final pvpChallengesProvider = FutureProvider<List<PvpChallenge>>((ref) async {
  final result = await ref.watch(socialRepositoryProvider).challenges();
  return result.fold(onSuccess: (c) => c, onFailure: (e) => throw e);
});

/// Guild chat, oldest message first. History comes over REST, new messages over
/// the socket; sending goes through REST.
class GuildChat
    extends AutoDisposeFamilyAsyncNotifier<List<GuildMessage>, String> {
  @override
  Future<List<GuildMessage>> build(String arg) async {
    ref.listen(realtimeEventsProvider, (_, next) {
      final event = next.valueOrNull;
      if (event == null) return;
      if (event.name == RealtimeEvent.connected) _reload();
      if (event.name == RealtimeEvent.guildMessage &&
          event.data['guildId'] == arg) {
        _add(GuildMessage.fromJson(event.data));
      }
    });
    return _load();
  }

  Future<List<GuildMessage>> _load() async {
    final result = await ref.read(socialRepositoryProvider).messages(arg);
    return result.fold(onSuccess: (m) => m, onFailure: (e) => throw e);
  }

  /// Fills the gap left by a lost connection.
  Future<void> _reload() async {
    if (!state.hasValue) return;
    final result = await ref.read(socialRepositoryProvider).messages(arg);
    result.valueOrNull?.forEach(_add);
  }

  /// The sender gets the message twice: as the reply and over the socket.
  void _add(GuildMessage message) {
    final messages = state.valueOrNull;
    if (messages == null || messages.any((m) => m.id == message.id)) return;
    state = AsyncData(
      [...messages, message]
        ..sort((a, b) => a.createdAt.compareTo(b.createdAt)),
    );
  }

  Future<void> send(String body) async {
    final result = await ref
        .read(socialRepositoryProvider)
        .sendMessage(arg, body);
    result.fold(onSuccess: _add, onFailure: (e) => throw e);
  }
}

final guildChatProvider = AsyncNotifierProvider.autoDispose
    .family<GuildChat, List<GuildMessage>, String>(GuildChat.new);
