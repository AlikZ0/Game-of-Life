import 'quest_enums.dart';

/// Domain entity for a Quest. Rewards come from the API ready to show; only
/// the streak bonus is added at completion time.
class Quest {
  const Quest({
    required this.id,
    required this.title,
    this.description,
    required this.cadence,
    required this.difficulty,
    required this.status,
    required this.xpReward,
    required this.goldReward,
    this.skillKey,
    required this.energyCost,
    this.bossId,
    required this.damage,
    this.daysOfWeek = const [],
    this.completedForPeriod = false,
    this.dueToday = true,
  });

  final String id;
  final String title;
  final String? description;
  final QuestCadence cadence;
  final QuestDifficulty difficulty;
  final QuestStatus status;

  final int xpReward;
  final int goldReward;
  final String? skillKey;
  final int energyCost;

  final String? bossId;
  final int damage;

  /// Weekdays a daily quest is due on, 1 = Monday; empty means every day.
  final List<int> daysOfWeek;

  /// Whether the quest is already completed for the current period (day/week/
  /// month). Drives the checkbox state on the dashboard.
  final bool completedForPeriod;

  /// False on days excluded by [daysOfWeek].
  final bool dueToday;

  bool get isLinkedToBoss => bossId != null;

  Quest copyWith({QuestStatus? status, bool? completedForPeriod}) => Quest(
    id: id,
    title: title,
    description: description,
    cadence: cadence,
    difficulty: difficulty,
    status: status ?? this.status,
    xpReward: xpReward,
    goldReward: goldReward,
    skillKey: skillKey,
    energyCost: energyCost,
    bossId: bossId,
    damage: damage,
    daysOfWeek: daysOfWeek,
    completedForPeriod: completedForPeriod ?? this.completedForPeriod,
    dueToday: dueToday,
  );
}

/// Draft used by the create/edit sheet before it becomes a persisted [Quest].
class QuestDraft {
  const QuestDraft({
    this.id,
    this.title = '',
    this.description,
    this.cadence = QuestCadence.daily,
    this.difficulty = QuestDifficulty.medium,
    this.skillKey,
    this.bossId,
    this.daysOfWeek = const [],
  });

  final String? id;
  final String title;
  final String? description;
  final QuestCadence cadence;
  final QuestDifficulty difficulty;
  final String? skillKey;
  final String? bossId;
  final List<int> daysOfWeek;

  bool get isEditing => id != null;

  /// Every field is sent, so that clearing one on edit takes effect.
  Map<String, dynamic> toJson() => {
    'title': title.trim(),
    'description': description?.trim() ?? '',
    'cadence': cadence.apiValue,
    'difficulty': difficulty.apiValue,
    'skillKey': skillKey,
    'bossId': bossId,
    'repeatRule':
        cadence == QuestCadence.daily &&
            daysOfWeek.isNotEmpty &&
            daysOfWeek.length < 7
        ? {
            'daysOfWeek': [...daysOfWeek]..sort(),
          }
        : null,
  };
}
