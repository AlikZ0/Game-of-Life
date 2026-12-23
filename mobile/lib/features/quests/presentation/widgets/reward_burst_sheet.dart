import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../core/widgets/primary_button.dart';
import '../../domain/entities/quest_reward.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import 'package:life_quest/l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../domain/entities/quest.dart';
import '../providers/quests_controller.dart';

/// Completes [quest] and celebrates the reward, or explains why it failed.
Future<void> completeQuestWithReward(
  BuildContext context,
  WidgetRef ref,
  Quest quest,
) async {
  if (quest.completedForPeriod) return;
  QuestReward? reward;
  await runAction(context, () async {
    reward = await ref
        .read(questsControllerProvider.notifier)
        .complete(quest.id);
  });
  if (reward != null && context.mounted) {
    await RewardBurstSheet.show(context, reward!);
  }
}

/// Celebratory bottom sheet shown after completing a quest: XP, gold, boss
/// damage, streak, and any level-up.
class RewardBurstSheet extends StatefulWidget {
  const RewardBurstSheet({super.key, required this.reward});
  final QuestReward reward;

  static Future<void> show(BuildContext context, QuestReward reward) =>
      showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        builder: (_) => RewardBurstSheet(reward: reward),
      );

  @override
  State<RewardBurstSheet> createState() => _RewardBurstSheetState();
}

class _RewardBurstSheetState extends State<RewardBurstSheet>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 650),
  )..forward();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final l10n = AppLocalizations.of(context);
    final r = widget.reward;
    final scale = CurvedAnimation(
      parent: _controller,
      curve: Curves.elasticOut,
    );

    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.xxl,
        AppSpacing.md,
        AppSpacing.xxl,
        AppSpacing.xxl,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ScaleTransition(
            scale: scale,
            child: Container(
              height: 96,
              width: 96,
              decoration: const BoxDecoration(
                gradient: AppColors.heroGradient,
                shape: BoxShape.circle,
              ),
              child: Icon(
                r.bossDefeated
                    ? Icons.emoji_events_rounded
                    : Icons.check_rounded,
                color: Colors.white,
                size: 52,
              ),
            ),
          ),
          AppSpacing.vXl,
          Text(
            r.leveledUp ? l10n.levelUp(r.newLevel) : l10n.questComplete,
            style: text.headlineMedium,
            textAlign: TextAlign.center,
          ),
          AppSpacing.vLg,
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            alignment: WrapAlignment.center,
            children: [
              _RewardChip(
                icon: Icons.bolt_rounded,
                label: Formatters.xp(r.xpAwarded),
                color: AppColors.xp,
              ),
              _RewardChip(
                icon: Icons.paid_rounded,
                label: l10n.goldAmount(Formatters.count(r.goldAwarded)),
                color: AppColors.gold,
              ),
              if (r.skillKey != null)
                _RewardChip(
                  icon: Icons.auto_graph_rounded,
                  label: l10n.skillName(r.skillKey!),
                  color: AppColors.secondary,
                ),
              if (r.bossDamage > 0)
                _RewardChip(
                  icon: Icons.local_fire_department_rounded,
                  label: l10n.damageAmount(r.bossDamage),
                  color: AppColors.tertiary,
                ),
              if (r.streakCount > 0)
                _RewardChip(
                  icon: Icons.whatshot_rounded,
                  label: l10n.streakDays(r.streakCount),
                  color: AppColors.warning,
                ),
            ],
          ),
          if (r.streakMilestone != null) ...[
            AppSpacing.vLg,
            Text(
              l10n.streakMilestoneReached(r.streakMilestone!),
              style: text.titleMedium?.copyWith(color: AppColors.warning),
              textAlign: TextAlign.center,
            ),
          ],
          if (r.fatigued) ...[
            AppSpacing.vLg,
            Text(
              l10n.fatiguedHint,
              style: text.bodySmall,
              textAlign: TextAlign.center,
            ),
          ],
          if (r.bossDefeated) ...[
            AppSpacing.vLg,
            Text(
              l10n.bossDefeated,
              style: text.titleMedium?.copyWith(color: AppColors.gold),
            ),
          ],
          AppSpacing.vXxl,
          PrimaryButton(
            label: l10n.claimRewards,
            icon: Icons.auto_awesome_rounded,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ),
    );
  }
}

class _RewardChip extends StatelessWidget {
  const _RewardChip({
    required this.icon,
    required this.label,
    required this.color,
  });
  final IconData icon;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.16),
        borderRadius: AppRadius.rPill,
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 16, color: color),
          AppSpacing.hSm,
          Text(
            label,
            style: TextStyle(
              color: color,
              fontWeight: FontWeight.w700,
              fontSize: 13,
            ),
          ),
        ],
      ),
    );
  }
}
