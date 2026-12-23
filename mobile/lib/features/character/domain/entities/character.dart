import 'character_class.dart';

/// Core domain entity for the player's character. Mirrors the Prisma
/// `Character` model. Includes derived progression helpers used across the app.
class Character {
  const Character({
    required this.id,
    required this.name,
    required this.avatarKey,
    required this.characterClass,
    required this.level,
    required this.xp,
    required this.xpForNextLevel,
    required this.totalXp,
    required this.gold,
    required this.hp,
    required this.maxHp,
    required this.energy,
    required this.maxEnergy,
    this.activeTitle,
    this.timezone = 'UTC',
  });

  final String id;
  final String name;
  final String avatarKey;
  final CharacterClassType characterClass;

  final int level;

  /// XP earned within the current level.
  final int xp;

  /// XP this level takes in total, from the API.
  final int xpForNextLevel;
  final int totalXp;
  final int gold;
  final int hp;
  final int maxHp;
  final int energy;
  final int maxEnergy;
  final String? activeTitle;

  /// IANA name; decides when a day ends for quests and streaks.
  final String timezone;

  /// Progress toward the next level, 0..1.
  double get levelProgress {
    final needed = xpForNextLevel;
    if (needed <= 0) return 0;
    return (xp / needed).clamp(0.0, 1.0);
  }

  double get hpFraction => maxHp == 0 ? 0 : (hp / maxHp).clamp(0.0, 1.0);
  double get energyFraction =>
      maxEnergy == 0 ? 0 : (energy / maxEnergy).clamp(0.0, 1.0);
}
