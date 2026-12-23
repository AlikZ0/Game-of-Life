/// Domain entity for the player's daily streak. Mirrors Prisma `Streak`.
class Streak {
  const Streak({
    required this.current,
    required this.longest,
    required this.freezeCount,
    this.lastActiveDay,
  });

  final int current;
  final int longest;
  final int freezeCount;
  final String? lastActiveDay; // YYYY-MM-DD

  /// Days in a row → bonus gold.
  static const milestoneGold = {
    3: 25,
    7: 75,
    14: 150,
    30: 400,
    60: 1000,
    100: 2500,
    365: 15000,
  };
  static Iterable<int> get milestones => milestoneGold.keys;

  static const freezePrice = 40;

  /// The next milestone the user is working toward.
  int get nextMilestone =>
      milestones.firstWhere((m) => m > current, orElse: () => current);

  /// Progress toward [nextMilestone], 0..1.
  double get milestoneProgress {
    final prev = milestones.lastWhere((m) => m <= current, orElse: () => 0);
    final span = nextMilestone - prev;
    if (span <= 0) return 1;
    return ((current - prev) / span).clamp(0.0, 1.0);
  }

  static const empty = Streak(current: 0, longest: 0, freezeCount: 0);
}
