import '../../../../core/utils/result.dart';
import '../entities/quest.dart';
import '../entities/quest_reward.dart';

abstract interface class QuestRepository {
  /// Lists the active quests.
  Future<Result<List<Quest>>> getQuests();

  Future<Result<Quest>> createQuest(QuestDraft draft);

  Future<Result<Quest>> updateQuest(QuestDraft draft);

  Future<Result<void>> archiveQuest(String id);

  /// Completes a quest for the current period; returns the awarded rewards.
  Future<Result<QuestReward>> completeQuest(String id);
}
