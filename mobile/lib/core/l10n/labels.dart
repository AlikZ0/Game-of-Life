import '../../l10n/app_localizations.dart';
import '../network/api_exception.dart';
import '../utils/formatters.dart';

/// Localized names for values that come from the API as codes or English text.
extension ApiLabels on AppLocalizations {
  String difficulty(String value) => switch (value) {
    'TRIVIAL' => difficultyTrivial,
    'EASY' => difficultyEasy,
    'MEDIUM' => difficultyMedium,
    'HARD' => difficultyHard,
    'EPIC' => difficultyEpic,
    _ => Formatters.enumLabel(value),
  };

  String cadence(String value) => switch (value) {
    'DAILY' => cadenceDaily,
    'WEEKLY' => cadenceWeekly,
    'MONTHLY' => cadenceMonthly,
    'ONE_OFF' => cadenceOneOff,
    _ => Formatters.enumLabel(value),
  };

  String className(String value) => switch (value) {
    'WARRIOR' => classWarrior,
    'MAGE' => classMage,
    'ROGUE' => classRogue,
    'RANGER' => classRanger,
    'PALADIN' => classPaladin,
    _ => Formatters.enumLabel(value),
  };

  String classTagline(String value) => switch (value) {
    'WARRIOR' => classWarriorTagline,
    'MAGE' => classMageTagline,
    'ROGUE' => classRogueTagline,
    'RANGER' => classRangerTagline,
    'PALADIN' => classPaladinTagline,
    _ => '',
  };

  /// Accepts a skill's key or its English name.
  String skillName(String value) => switch (value.toLowerCase()) {
    'programming' => skillProgramming,
    'fitness' => skillFitness,
    'reading' => skillReading,
    'english' => skillEnglish,
    'business' => skillBusiness,
    'finance' => skillFinance,
    'leadership' => skillLeadership,
    'discipline' => skillDiscipline,
    _ => Formatters.enumLabel(value),
  };

  /// The coach's quest idea for a skill.
  String coachQuest(String skillKey, String fallback) => switch (skillKey) {
    'programming' => coachQuestProgramming,
    'fitness' => coachQuestFitness,
    'reading' => coachQuestReading,
    'english' => coachQuestEnglish,
    'business' => coachQuestBusiness,
    'finance' => coachQuestFinance,
    'leadership' => coachQuestLeadership,
    'discipline' => coachQuestDiscipline,
    _ => fallback,
  };

  String metric(String value) =>
      value == 'QUESTS_COMPLETED' ? metricQuests : metricXp;

  String rarity(String value) => switch (value) {
    'BRONZE' => rarityBronze,
    'SILVER' => raritySilver,
    'GOLD' => rarityGold,
    'LEGENDARY' => rarityLegendary,
    _ => Formatters.enumLabel(value),
  };

  String guildRole(String value) => switch (value) {
    'LEADER' => roleLeader,
    'OFFICER' => roleOfficer,
    _ => roleMember,
  };

  String itemType(String value) => switch (value) {
    'TITLE' => itemTypeTitle,
    'REWARD_COUPON' => itemTypeCoupon,
    'COSMETIC_AVATAR' => itemTypeAvatar,
    'COSMETIC_THEME' => itemTypeTheme,
    'COSMETIC_FRAME' => itemTypeFrame,
    _ => itemTypeConsumable,
  };

  /// Catalog items have a name here; the user's own rewards keep theirs.
  String itemName(String refKey, String fallback) => switch (refKey) {
    'energy_potion' => itemEnergyPotion,
    'streak_freeze' => itemStreakFreeze,
    'theme_aurora' => itemThemeAurora,
    'theme_obsidian' => itemThemeObsidian,
    'frame_ember' => itemFrameEmber,
    'frame_starlight' => itemFrameStarlight,
    'frame_legend' => itemFrameLegend,
    'avatar_phoenix' => itemAvatarPhoenix,
    'avatar_dragon' => itemAvatarDragon,
    'title_pathfinder' => heroTitle('Pathfinder'),
    'title_unbroken' => heroTitle('Unbroken'),
    'title_season_champion' => heroTitle('Season Champion'),
    _ => fallback,
  };

  /// Titles are stored on the character by their English name.
  String heroTitle(String name) => switch (name) {
    'Pathfinder' => titlePathfinder,
    'Unbroken' => titleUnbroken,
    'Season Champion' => titleSeasonChampion,
    _ => name,
  };

  /// `season_2026_q4` → "Autumn Season 2026".
  String seasonName(String id, String fallback) {
    final match = RegExp(r'^season_(\d{4})_q([1-4])$').firstMatch(id);
    if (match == null) return fallback;
    final year = match[1]!;
    return switch (match[2]) {
      '1' => seasonWinter(year),
      '2' => seasonSpring(year),
      '3' => seasonSummer(year),
      _ => seasonAutumn(year),
    };
  }

  String achievementName(String id, String fallback) {
    final tier = int.tryParse(id.split('_').last);
    return switch (id) {
      'first_boss' => achFirstBoss,
      'boss_hunter' => achBossHunter,
      'gold_hoarder' => achGoldHoarder,
      'quests_completed_1000' => achLegend,
      'streak_365' => achUnbreakable,
      _ when tier != null && id.startsWith('quests_completed_') => achQuests(
        tier,
      ),
      _ when tier != null && id.startsWith('streak_') => achStreak(tier),
      _ when tier != null && id.startsWith('level_') => achLevel(tier),
      _ => fallback,
    };
  }

  String achievementGoal(String type, int threshold, String fallback) =>
      switch (type) {
        'QUESTS_COMPLETED' => achGoalQuests(threshold),
        'STREAK_DAYS' => achGoalStreak(threshold),
        'CHARACTER_LEVEL' => achGoalLevel(threshold),
        'BOSSES_DEFEATED' => achGoalBosses(threshold),
        'GOLD_EARNED' => achGoalGold(threshold),
        _ => fallback,
      };

  /// `2d 4h` / `3h 12m` / `45m`.
  String countdown(Duration d) {
    if (d.isNegative) return timeExpired;
    if (d.inDays > 0) return timeDaysHours(d.inDays, d.inHours % 24);
    if (d.inHours > 0) return timeHoursMinutes(d.inHours, d.inMinutes % 60);
    return timeMinutes(d.inMinutes);
  }

  /// What to tell the user about a failed action.
  String errorText(Object error) {
    if (error is! ApiException) return errorGeneric;
    final known = switch (error.message) {
      ApiException.offline => errorOffline,
      'Invalid credentials' => errorCredentials,
      'Wrong password' => errorWrongPassword,
      'Email already registered' => errorEmailTaken,
      'Invalid or expired code' => errorResetCode,
      'Email is not configured' => errorUnavailable,
      'Quest already completed this period' => errorQuestDone,
      'Quest is not scheduled for today' => errorQuestNotToday,
      'Not enough gold' => errorNotEnoughGold,
      'Reward out of stock' => errorOutOfStock,
      'Already a member of a guild' => errorAlreadyInGuild,
      'Guild is full' => errorGuildFull,
      'Guild name or tag is already taken' => errorGuildNameTaken,
      'Invite code not found' => errorInviteCode,
      'Opponent not found' => errorOpponent,
      'Cannot challenge yourself' => errorChallengeSelf,
      'You already have an open duel like this' => errorDuelExists,
      'Billing is not configured' => errorUnavailable,
      'Manage this subscription in the App Store or Google Play' =>
        errorManageInStore,
      _ => null,
    };
    if (known != null) return known;
    if (error.message.startsWith('You can hold at most')) {
      return errorFreezeLimit;
    }
    return switch (error.statusCode) {
      null => errorGeneric,
      401 => errorSession,
      403 => errorForbidden,
      404 => errorNotFound,
      429 => errorTooMany,
      >= 500 => errorServer,
      _ => localeName == 'en' ? error.message : errorRejected,
    };
  }
}
