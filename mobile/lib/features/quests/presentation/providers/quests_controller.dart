import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/config/di.dart';
import '../../../../core/network/api_exception.dart';
import '../../data/datasources/quest_remote_datasource.dart';
import '../../data/repositories_impl/quest_repository_impl.dart';
import '../../domain/entities/quest.dart';
import '../../domain/entities/quest_reward.dart';
import '../../domain/repositories/quest_repository.dart';
import '../../domain/usecases/complete_quest_usecase.dart';
import '../../../../core/config/refresh.dart';
import '../../../../core/utils/result.dart';
import '../../../bosses/presentation/providers/bosses_providers.dart';

// ── DI ────────────────────────────────────────────────────────────────────
final questRemoteDataSourceProvider = Provider<QuestRemoteDataSource>(
  (ref) => QuestRemoteDataSource(ref.watch(dioProvider)),
);

final questRepositoryProvider = Provider<QuestRepository>(
  (ref) => QuestRepositoryImpl(ref.watch(questRemoteDataSourceProvider)),
);

final completeQuestProvider = Provider(
  (ref) => CompleteQuest(ref.watch(questRepositoryProvider)),
);

/// Selected cadence filter on the dashboard (null = all).
final questCadenceFilterProvider = StateProvider<String?>((ref) => null);

/// The player's active quests. Mutations throw an [ApiException] on failure.
class QuestsController extends AsyncNotifier<List<Quest>> {
  QuestRepository get _repo => ref.read(questRepositoryProvider);

  @override
  Future<List<Quest>> build() {
    ref.watch(questRepositoryProvider); // another session, another list
    return _fetch();
  }

  Future<List<Quest>> _fetch() async =>
      _unwrap(await ref.read(questRepositoryProvider).getQuests());

  /// Reloads the list, keeping the current one on screen meanwhile.
  Future<void> refresh() async {
    state = await AsyncValue.guard(_fetch);
  }

  /// Marks a quest complete right away, then commits it. On failure the
  /// previous state is restored.
  Future<QuestReward> complete(String questId) async {
    final previous = state;
    _update((q) => q.id == questId ? q.copyWith(completedForPeriod: true) : q);
    try {
      final reward = _unwrap(await ref.read(completeQuestProvider)(questId));
      refreshProgress(ref.invalidate);
      return reward;
    } catch (_) {
      state = previous;
      rethrow;
    }
  }

  Future<void> save(QuestDraft draft) async {
    _unwrap(
      draft.isEditing
          ? await _repo.updateQuest(draft)
          : await _repo.createQuest(draft),
    );
    ref.invalidate(bossesProvider);
    await refresh();
  }

  Future<void> archive(String questId) async {
    _unwrap(await _repo.archiveQuest(questId));
    ref.invalidate(bossesProvider);
    await refresh();
  }

  void _update(Quest Function(Quest) change) {
    final quests = state.valueOrNull;
    if (quests != null) state = AsyncData([for (final q in quests) change(q)]);
  }

  T _unwrap<T>(Result<T> result) =>
      result.fold(onSuccess: (value) => value, onFailure: (e) => throw e);
}

final questsControllerProvider =
    AsyncNotifierProvider<QuestsController, List<Quest>>(QuestsController.new);
