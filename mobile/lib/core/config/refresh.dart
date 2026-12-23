import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/achievements/presentation/providers/achievements_providers.dart';
import '../../features/ai_coach/presentation/providers/coach_providers.dart';
import '../../features/battle_pass/presentation/providers/battle_pass_providers.dart';
import '../../features/bosses/presentation/providers/bosses_providers.dart';
import '../../features/character/presentation/providers/character_providers.dart';
import '../../features/economy/presentation/providers/economy_providers.dart';
import '../../features/skills/presentation/providers/skills_providers.dart';
import '../../features/social/presentation/providers/social_providers.dart';
import '../../features/stats/presentation/providers/stats_providers.dart';
import '../../features/streaks/presentation/providers/streak_providers.dart';

/// Marks everything a completed quest can change as stale. Only what is on
/// screen is fetched again right away.
void refreshProgress(void Function(ProviderOrFamily provider) invalidate) {
  for (final provider in <ProviderOrFamily>[
    myCharacterProvider,
    streakProvider,
    skillsProvider,
    skillHeatmapProvider,
    bossesProvider,
    bossDetailProvider,
    achievementsProvider,
    battlePassProvider,
    myGuildProvider,
    pvpChallengesProvider,
    inventoryProvider,
    statsDashboardProvider,
    statsXpSeriesProvider,
    statsLifeBalanceProvider,
    coachAnalysisProvider,
  ]) {
    invalidate(provider);
  }
}
