/// The reward payload returned by `POST /quests/:id/complete`. Drives the
/// celebratory reward animation on the dashboard.
class QuestReward {
  const QuestReward({
    required this.xpAwarded,
    required this.goldAwarded,
    required this.leveledUp,
    required this.newLevel,
    this.skillKey,
    this.bossDamage = 0,
    this.bossDefeated = false,
    this.streakCount = 0,
    this.streakMilestone,
    this.fatigued = false,
  });

  final int xpAwarded;
  final int goldAwarded;
  final bool leveledUp;
  final int newLevel;
  final String? skillKey;
  final int bossDamage;
  final bool bossDefeated;
  final int streakCount;

  /// Set when this completion reached a streak milestone.
  final int? streakMilestone;

  /// Energy ran out, so the reward was smaller.
  final bool fatigued;
}
