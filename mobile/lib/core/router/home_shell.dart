import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:life_quest/l10n/app_localizations.dart';
import '../../features/character/data/device_timezone.dart';
import '../../features/character/presentation/providers/character_providers.dart';
import '../../features/quests/presentation/providers/quests_controller.dart';
import '../../features/social/presentation/providers/social_providers.dart';
import '../config/refresh.dart';
import '../l10n/labels.dart';
import '../push/push_service.dart';
import '../realtime/realtime_client.dart';
import '../widgets/feedback.dart';

/// The persistent bottom-navigation shell wrapping the five primary branches:
/// Quests · Skills · Bosses · Social · Profile.
///
/// Uses [StatefulNavigationShell] so each tab keeps its own navigation stack
/// and scroll position.
///
/// It exists exactly while a player is signed in, so it also looks after live
/// events, push registration and the time zone.
class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> {
  StatefulNavigationShell get navigationShell => widget.navigationShell;

  @override
  void initState() {
    super.initState();
    unawaited(ref.read(pushServiceProvider).restore());
    unawaited(_syncTimezone());
  }

  /// Days, streaks and reminders follow the player when they travel. The API
  /// allows one change a day.
  Future<void> _syncTimezone() async {
    try {
      final timezone = await deviceTimezone();
      final character = await ref.read(myCharacterProvider.future);
      if (!mounted || character.timezone == timezone) return;
      final result = await ref
          .read(characterRepositoryProvider)
          .setTimezone(timezone);
      if (mounted && result.isSuccess) {
        ref.invalidate(questsControllerProvider);
        refreshProgress(ref.invalidate);
      }
    } catch (_) {
      // Not worth bothering the user; the next start tries again.
    }
  }

  void _onEvent(RealtimeEvent event) {
    switch (event.name) {
      case RealtimeEvent.achievementUnlocked:
        refreshProgress(ref.invalidate);
        final l10n = AppLocalizations.of(context);
        final names = [
          for (final a
              in event.data['achievements'] as List<dynamic>? ?? const [])
            l10n.achievementName(a['id'] as String, a['name'] as String),
        ];
        if (names.isNotEmpty) {
          showMessage(context, l10n.achievementUnlocked(names.join(', ')));
        }
      case RealtimeEvent.levelUp:
        ref.invalidate(myCharacterProvider);
      case RealtimeEvent.leaderboard:
        ref.invalidate(myGuildProvider);
        ref.invalidate(pvpChallengesProvider);
    }
  }

  static const _destinations = <_NavItem>[
    _NavItem(Icons.explore_outlined, Icons.explore_rounded),
    _NavItem(Icons.auto_graph_outlined, Icons.auto_graph_rounded),
    _NavItem(
      Icons.local_fire_department_outlined,
      Icons.local_fire_department_rounded,
    ),
    _NavItem(Icons.groups_outlined, Icons.groups_rounded),
    _NavItem(Icons.person_outline_rounded, Icons.person_rounded),
  ];

  void _onTap(int index) => navigationShell.goBranch(
    index,
    // Tapping the active tab pops it back to its root.
    initialLocation: index == navigationShell.currentIndex,
  );

  @override
  Widget build(BuildContext context) {
    ref.listen(realtimeEventsProvider, (_, next) {
      if (next.valueOrNull case final event?) _onEvent(event);
    });
    final l10n = AppLocalizations.of(context);
    final labels = <String>[
      l10n.navQuests,
      l10n.navSkills,
      l10n.navBosses,
      l10n.navSocial,
      l10n.navProfile,
    ];
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: navigationShell.currentIndex,
        onDestinationSelected: _onTap,
        destinations: [
          for (var i = 0; i < _destinations.length; i++)
            NavigationDestination(
              icon: Icon(_destinations[i].icon),
              selectedIcon: Icon(_destinations[i].activeIcon),
              label: labels[i],
            ),
        ],
      ),
    );
  }
}

class _NavItem {
  const _NavItem(this.icon, this.activeIcon);
  final IconData icon;
  final IconData activeIcon;
}
