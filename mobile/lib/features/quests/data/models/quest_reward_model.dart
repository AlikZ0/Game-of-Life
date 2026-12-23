import 'package:freezed_annotation/freezed_annotation.dart';

import '../../domain/entities/quest_reward.dart';

part 'quest_reward_model.freezed.dart';
part 'quest_reward_model.g.dart';

/// DTO for the completion reward envelope returned by `/quests/:id/complete`.
@freezed
abstract class QuestRewardModel with _$QuestRewardModel {
  const QuestRewardModel._();

  const factory QuestRewardModel({
    required int xpAwarded,
    required int goldAwarded,
    @Default(0) int levelsGained,
    required int newLevel,
    String? skillKey,
    @Default(0) int bossDamage,
    @Default(false) bool bossDefeated,
    @Default(0) int streak,
    int? streakMilestone,
    @Default(false) bool fatigued,
  }) = _QuestRewardModel;

  factory QuestRewardModel.fromJson(Map<String, dynamic> json) =>
      _$QuestRewardModelFromJson(json);

  QuestReward toEntity() => QuestReward(
    xpAwarded: xpAwarded,
    goldAwarded: goldAwarded,
    leveledUp: levelsGained > 0,
    newLevel: newLevel,
    skillKey: skillKey,
    bossDamage: bossDamage,
    bossDefeated: bossDefeated,
    streakCount: streak,
    streakMilestone: streakMilestone,
    fatigued: fatigued,
  );
}
