/// Domain entity for a PvP challenge. Mirrors Prisma `PvpChallenge`.
class PvpChallenge {
  const PvpChallenge({
    required this.id,
    required this.challengerId,
    required this.opponentName,
    required this.metric,
    required this.status,
    required this.challengerScore,
    required this.opponentScore,
    required this.endAt,
    required this.isChallenger,
    this.winnerId,
  });

  factory PvpChallenge.fromJson(Map<String, dynamic> json) => PvpChallenge(
    id: json['id'] as String,
    challengerId: json['challengerId'] as String,
    opponentName: json['opponentName'] as String,
    metric: json['metric'] as String,
    status: json['status'] as String,
    challengerScore: json['challengerScore'] as int,
    opponentScore: json['opponentScore'] as int,
    endAt: DateTime.parse(json['endAt'] as String),
    isChallenger: json['isChallenger'] as bool,
    winnerId: json['winnerId'] as String?,
  );

  final String id;
  final String challengerId;

  /// The other player, whoever started the duel.
  final String opponentName;
  final String metric; // XP | QUESTS_COMPLETED
  final String status; // PENDING | ACTIVE | FINISHED | CANCELLED
  final int challengerScore;
  final int opponentScore;
  final DateTime endAt;
  final bool isChallenger;
  final String? winnerId;

  int get myScore => isChallenger ? challengerScore : opponentScore;
  int get theirScore => isChallenger ? opponentScore : challengerScore;
  bool get isActive => status == 'ACTIVE';
  bool get isPending => status == 'PENDING';
  bool get isFinished => status == 'FINISHED';
  bool get isDraw => isFinished && winnerId == null;
  bool get isWon =>
      winnerId != null && (winnerId == challengerId) == isChallenger;
}
