/// Domain entities for guilds, parsed straight from the API: they carry no
/// behaviour that would justify separate transport models.
class Guild {
  const Guild({
    required this.id,
    required this.name,
    required this.tag,
    required this.description,
    required this.level,
    required this.xp,
    required this.memberCount,
    required this.isPublic,
    this.inviteCode,
    this.myRole,
    this.members = const [],
    this.missions = const [],
  });

  factory Guild.fromJson(Map<String, dynamic> json) => Guild(
    id: json['id'] as String,
    name: json['name'] as String,
    tag: json['tag'] as String,
    description: json['description'] as String? ?? '',
    level: json['level'] as int,
    xp: int.parse(json['xp'] as String), // BigInt, sent as a string
    memberCount: json['memberCount'] as int,
    isPublic: json['isPublic'] as bool,
    inviteCode: json['inviteCode'] as String?,
    myRole: json['myRole'] as String?,
    members: [
      for (final m in json['members'] as List<dynamic>? ?? const [])
        GuildMember.fromJson(m as Map<String, dynamic>),
    ],
    missions: [
      for (final m in json['missions'] as List<dynamic>? ?? const [])
        GuildMission.fromJson(m as Map<String, dynamic>),
    ],
  );

  final String id;
  final String name;
  final String tag;
  final String description;
  final int level;
  final int xp;
  final int memberCount;
  final bool isPublic;

  // Only in one's own guild.
  final String? inviteCode;
  final String? myRole; // LEADER | OFFICER | MEMBER
  final List<GuildMember> members;
  final List<GuildMission> missions;

  bool get isLeader => myRole == 'LEADER';
}

class GuildMember {
  const GuildMember({
    required this.characterId,
    required this.name,
    required this.role,
    required this.weeklyXp,
    required this.level,
  });

  factory GuildMember.fromJson(Map<String, dynamic> json) {
    final character = json['character'] as Map<String, dynamic>;
    return GuildMember(
      characterId: json['characterId'] as String,
      name: character['name'] as String,
      role: json['role'] as String,
      weeklyXp: json['weeklyXp'] as int,
      level: character['level'] as int,
    );
  }

  final String characterId;
  final String name;
  final String role; // LEADER | OFFICER | MEMBER
  final int weeklyXp;
  final int level;
}

class GuildMission {
  const GuildMission({
    required this.id,
    required this.title,
    required this.targetValue,
    required this.currentValue,
    required this.metric,
    required this.rewardGold,
    required this.expiresAt,
    required this.isCompleted,
  });

  factory GuildMission.fromJson(Map<String, dynamic> json) => GuildMission(
    id: json['id'] as String,
    title: json['title'] as String,
    targetValue: json['targetValue'] as int,
    currentValue: json['currentValue'] as int,
    metric: json['metric'] as String,
    rewardGold: json['rewardGold'] as int,
    expiresAt: DateTime.parse(json['expiresAt'] as String),
    isCompleted: json['completedAt'] != null,
  );

  final String id;
  final String title;
  final int targetValue;
  final int currentValue;
  final String metric; // XP | QUESTS_COMPLETED
  final int rewardGold; // for every member
  final DateTime expiresAt;
  final bool isCompleted;

  double get progress =>
      targetValue == 0 ? 0 : (currentValue / targetValue).clamp(0.0, 1.0);
}

class GuildMessage {
  const GuildMessage({
    required this.id,
    required this.characterId,
    required this.authorName,
    required this.body,
    required this.createdAt,
  });

  factory GuildMessage.fromJson(Map<String, dynamic> json) => GuildMessage(
    id: json['id'] as String,
    characterId: json['characterId'] as String,
    authorName: json['authorName'] as String,
    body: json['body'] as String,
    createdAt: DateTime.parse(json['createdAt'] as String),
  );

  final String id;
  final String characterId;
  final String authorName;
  final String body;
  final DateTime createdAt;
}
