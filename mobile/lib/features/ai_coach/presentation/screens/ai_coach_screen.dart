import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../domain/entities/coach_analysis.dart';
import '../providers/coach_providers.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../quests/domain/entities/quest.dart';
import '../../../quests/domain/entities/quest_enums.dart';
import '../../../quests/presentation/providers/quests_controller.dart';

/// AI Coach: a personalized analysis of recent activity with strengths, weak
/// areas, and recommended quests.
class AiCoachScreen extends ConsumerWidget {
  const AiCoachScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final analysis = ref.watch(coachAnalysisProvider(l10n.localeName));

    return Scaffold(
      appBar: AppBar(title: Text(l10n.quickAiCoach)),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(coachAnalysisProvider),
        child: analysis.when(
          loading: () => LoadingView(message: l10n.coachLoading),
          error: (e, _) => ErrorView(
            message: l10n.errorText(e),
            onRetry: () => ref.invalidate(coachAnalysisProvider),
          ),
          data: (a) => ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              _CoachHeader(analysis: a),
              AppSpacing.vXl,
              if (a.strengths.isNotEmpty) ...[
                _ChipSection(
                  title: l10n.strengths,
                  icon: Icons.trending_up_rounded,
                  color: AppColors.success,
                  labels: a.strengths,
                ),
                AppSpacing.vLg,
              ],
              if (a.weakAreas.isNotEmpty) ...[
                _ChipSection(
                  title: l10n.needsAttention,
                  icon: Icons.trending_down_rounded,
                  color: AppColors.warning,
                  labels: a.weakAreas,
                ),
                AppSpacing.vXl,
              ],
              if (a.suggestedQuests.isNotEmpty) ...[
                Text(
                  l10n.suggestedQuests,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                AppSpacing.vLg,
                for (final q in a.suggestedQuests) ...[
                  _SuggestedQuestCard(quest: q),
                  AppSpacing.vMd,
                ],
              ] else
                EmptyView(
                  title: l10n.coachEmpty,
                  subtitle: l10n.coachEmptyHint,
                  icon: Icons.psychology_rounded,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CoachHeader extends StatelessWidget {
  const _CoachHeader({required this.analysis});
  final CoachAnalysis analysis;

  /// The rule-based advice, put together from the numbers.
  String _summary(AppLocalizations l10n) {
    final a = analysis;
    return [
      a.questsCompleted30d == 0
          ? l10n.coachNoData
          : l10n.coachDone(a.questsCompleted30d),
      if (a.currentStreak > 0) l10n.coachStreak(a.currentStreak),
      if (a.strengths.isNotEmpty)
        l10n.coachStrong(l10n.skillName(a.strengths.first)),
      if (a.weakAreas.isNotEmpty)
        l10n.coachWeak(l10n.skillName(a.weakAreas.first)),
    ].join(' ');
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.xl),
      decoration: const BoxDecoration(
        gradient: AppColors.heroGradient,
        borderRadius: AppRadius.rXl,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.auto_awesome_rounded,
                color: Colors.white,
                size: 36,
              ),
              AppSpacing.hMd,
              Expanded(
                child: Text(
                  analysis.aiSummary ?? _summary(l10n),
                  style: text.titleSmall?.copyWith(color: Colors.white),
                ),
              ),
            ],
          ),
          if (analysis.predictedLevelIn30d != null) ...[
            AppSpacing.vLg,
            Container(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.md,
                vertical: AppSpacing.sm,
              ),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.18),
                borderRadius: AppRadius.rMd,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.timeline_rounded,
                    color: Colors.white,
                    size: 18,
                  ),
                  AppSpacing.hSm,
                  Flexible(
                    child: Text(
                      l10n.projectedLevel(analysis.predictedLevelIn30d!),
                      style: text.labelMedium?.copyWith(color: Colors.white),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _ChipSection extends StatelessWidget {
  const _ChipSection({
    required this.title,
    required this.icon,
    required this.color,
    required this.labels,
  });

  final String title;
  final IconData icon;
  final Color color;
  final List<String> labels;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(icon, color: color, size: 20),
            AppSpacing.hSm,
            Text(title, style: text.titleSmall),
          ],
        ),
        AppSpacing.vMd,
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final label in labels)
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.md,
                  vertical: AppSpacing.sm,
                ),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.14),
                  borderRadius: AppRadius.rPill,
                ),
                child: Text(
                  AppLocalizations.of(context).skillName(label),
                  style: text.labelMedium?.copyWith(color: color),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _SuggestedQuestCard extends ConsumerStatefulWidget {
  const _SuggestedQuestCard({required this.quest});
  final SuggestedQuest quest;

  @override
  ConsumerState<_SuggestedQuestCard> createState() =>
      _SuggestedQuestCardState();
}

class _SuggestedQuestCardState extends ConsumerState<_SuggestedQuestCard> {
  bool _adding = false;

  Future<void> _add(String title) async {
    final quest = widget.quest;
    setState(() => _adding = true);
    await runAction(
      context,
      () => ref
          .read(questsControllerProvider.notifier)
          .save(
            QuestDraft(
              title: title,
              cadence: QuestCadence.fromApi(quest.cadence),
              difficulty: QuestDifficulty.fromApi(quest.difficulty),
              skillKey: quest.skillKey,
            ),
          ),
      success: AppLocalizations.of(context).questAdded,
    );
    if (mounted) setState(() => _adding = false);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final quest = widget.quest;
    final title = l10n.coachQuest(quest.skillKey, quest.title);
    // Already on the list: nothing to add.
    final added = (ref.watch(questsControllerProvider).valueOrNull ?? const [])
        .any((q) => q.title == title);
    final text = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final diffColor =
        AppColors.difficulty[quest.difficulty] ?? AppColors.accent;

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: AppRadius.rLg,
        border: Border.all(color: scheme.outline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(title, style: text.titleSmall)),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.sm,
                  vertical: 2,
                ),
                decoration: BoxDecoration(
                  color: diffColor.withValues(alpha: 0.16),
                  borderRadius: AppRadius.rSm,
                ),
                child: Text(
                  l10n.difficulty(quest.difficulty),
                  style: text.labelSmall?.copyWith(color: diffColor),
                ),
              ),
            ],
          ),
          AppSpacing.gapXs,
          Row(
            children: [
              Icon(
                Icons.repeat_rounded,
                size: 14,
                color: scheme.onSurfaceVariant,
              ),
              const SizedBox(width: 4),
              Text(l10n.cadence(quest.cadence), style: text.labelSmall),
              if (quest.skillKey.isNotEmpty) ...[
                AppSpacing.hSm,
                Icon(
                  Icons.auto_graph_rounded,
                  size: 14,
                  color: scheme.onSurfaceVariant,
                ),
                const SizedBox(width: 4),
                Text(l10n.skillName(quest.skillKey), style: text.labelSmall),
              ],
            ],
          ),
          AppSpacing.gapSm,
          Text(
            quest.isNeglected ? l10n.reasonNeglected : l10n.reasonStrength,
            style: text.bodySmall,
          ),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton.icon(
              onPressed: added || _adding ? null : () => _add(title),
              icon: Icon(added ? Icons.check_rounded : Icons.add_rounded),
              label: Text(added ? l10n.questAdded : l10n.addQuest),
            ),
          ),
        ],
      ),
    );
  }
}
