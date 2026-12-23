import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/router/app_routes.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../providers/bosses_providers.dart';
import '../widgets/boss_card.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import '../widgets/boss_create_sheet.dart';

/// Bosses tab: a two-column gallery of active + defeated bosses.
class BossesScreen extends ConsumerWidget {
  const BossesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final bosses = ref.watch(bossesProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.navBosses)),
      floatingActionButton: FloatingActionButton.extended(
        heroTag: null,
        backgroundColor: AppColors.tertiary,
        onPressed: () => showFormSheet<void>(context, const BossCreateSheet()),
        icon: const Icon(Icons.add_rounded, color: Colors.white),
        label: Text(
          l10n.summonBoss,
          style: const TextStyle(color: Colors.white),
        ),
      ),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(bossesProvider),
        child: bosses.when(
          loading: () => const LoadingView(),
          error: (e, _) => ErrorView(
            message: l10n.errorText(e),
            onRetry: () => ref.invalidate(bossesProvider),
          ),
          data: (list) {
            if (list.isEmpty) {
              return EmptyView(
                title: l10n.bossesEmpty,
                subtitle: l10n.bossesEmptyHint,
                icon: Icons.local_fire_department_rounded,
              );
            }
            return GridView.builder(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.lg,
                AppSpacing.lg,
                AppSpacing.lg,
                100,
              ),
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent: 260,
                mainAxisSpacing: AppSpacing.md,
                crossAxisSpacing: AppSpacing.md,
                mainAxisExtent: 236,
              ),
              itemCount: list.length,
              itemBuilder: (context, i) {
                final boss = list[i];
                return BossCard(
                  boss: boss,
                  onTap: () => context.pushNamed(
                    AppRoute.bossDetail.name,
                    pathParameters: {'bossId': boss.id},
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}
