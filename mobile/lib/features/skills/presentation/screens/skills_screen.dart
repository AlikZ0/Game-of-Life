import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../../../core/widgets/glass_card.dart';
import '../providers/skills_providers.dart';
import '../widgets/skill_heatmap.dart';
import '../widgets/skill_tile.dart';
import '../../../../core/l10n/labels.dart';

/// Skills tab: an activity heatmap card followed by a list of skills with
/// progress bars.
class SkillsScreen extends ConsumerWidget {
  const SkillsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final skills = ref.watch(skillsProvider);
    final heatmap = ref.watch(skillHeatmapProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.navSkills)),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(skillsProvider);
          ref.invalidate(skillHeatmapProvider);
        },
        child: skills.when(
          loading: () => const LoadingView(),
          error: (e, _) => ErrorView(
            message: l10n.errorText(e),
            onRetry: () => ref.invalidate(skillsProvider),
          ),
          data: (list) {
            if (list.isEmpty) {
              return EmptyView(
                title: l10n.skillsEmpty,
                subtitle: l10n.skillsEmptyHint,
                icon: Icons.auto_graph_rounded,
              );
            }
            return ListView(
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: [
                GlassCard(
                  blur: false,
                  child: heatmap.maybeWhen(
                    data: (cells) => SkillHeatmap(cells: cells),
                    orElse: () =>
                        const SizedBox(height: 120, child: LoadingView()),
                  ),
                ),
                AppSpacing.vXl,
                Text(
                  l10n.yourSkills,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                AppSpacing.vLg,
                for (final s in list) ...[SkillTile(skill: s), AppSpacing.vMd],
              ],
            );
          },
        ),
      ),
    );
  }
}
