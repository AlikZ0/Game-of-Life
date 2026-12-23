/// Named routes + paths for the entire app. Using an enum keeps navigation
/// type-safe (`context.goNamed(AppRoute.quests.name)`) and centralizes paths.
enum AppRoute {
  // Onboarding / auth
  onboarding('/onboarding', 'onboarding'),
  login('/login', 'login'),
  splash('/splash', 'splash'),
  register('/register', 'register'),
  forgotPassword('/forgot-password', 'forgot-password'),
  characterCreation('/create-character', 'character-creation'),

  // Home shell (bottom nav branches)
  quests('/quests', 'quests'),
  skills('/skills', 'skills'),
  bosses('/bosses', 'bosses'),
  social('/social', 'social'),
  profile('/profile', 'profile'),

  // Detail / pushed routes
  bossDetail('boss/:bossId', 'boss-detail'),
  achievements('/achievements', 'achievements'),
  inventory('/inventory', 'inventory'),
  shop('/shop', 'shop'),
  streaks('/streaks', 'streaks'),
  guild('/guild', 'guild'),
  guilds('/guilds', 'guilds'),
  pvp('/pvp', 'pvp'),
  stats('/stats', 'stats'),
  aiCoach('/ai-coach', 'ai-coach'),
  battlePass('/battle-pass', 'battle-pass'),
  paywall('/paywall', 'paywall'),
  settings('/settings', 'settings');

  const AppRoute(this.path, this.name);

  /// Path segment used in [GoRoute.path].
  final String path;

  /// Stable name used with `goNamed` / `pushNamed`.
  final String name;
}
