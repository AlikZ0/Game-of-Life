import 'package:flutter/material.dart';

import '../../../../core/theme/app_spacing.dart';
import '../../domain/entities/achievement.dart';
import '../../../../core/l10n/labels.dart';
import 'package:life_quest/l10n/app_localizations.dart';

/// A single achievement in the gallery grid. Locked ones are desaturated with a
/// progress ring; unlocked ones glow in their rarity color.
class AchievementTile extends StatelessWidget {
  const AchievementTile({super.key, required this.achievement});
  final Achievement achievement;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final a = achievement;
    final l10n = AppLocalizations.of(context);
    final goal = l10n.achievementGoal(
      a.criteria?['type'] as String? ?? '',
      (a.criteria?['threshold'] as num?)?.toInt() ?? 0,
      a.description,
    );
    final unlocked = a.isUnlocked;
    final color = a.rarityColor;
    final showSecret = a.isSecret && !unlocked;

    return Tooltip(
      triggerMode: TooltipTriggerMode.tap,
      message: showSecret
          ? l10n.secretAchievementHint
          : '$goal\n+${a.rewardXp} XP, ${l10n.goldAmount('${a.rewardGold}')}',
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: scheme.surface,
          borderRadius: AppRadius.rLg,
          border: Border.all(
            color: unlocked ? color.withValues(alpha: 0.6) : scheme.outline,
          ),
          boxShadow: unlocked
              ? [
                  BoxShadow(
                    color: color.withValues(alpha: 0.25),
                    blurRadius: 16,
                    offset: const Offset(0, 6),
                  ),
                ]
              : null,
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Stack(
              alignment: Alignment.center,
              children: [
                SizedBox(
                  height: 52,
                  width: 52,
                  child: CircularProgressIndicator(
                    value: unlocked ? 1 : a.progress,
                    strokeWidth: 3,
                    backgroundColor: scheme.surfaceContainerHighest,
                    valueColor: AlwaysStoppedAnimation(color),
                  ),
                ),
                Icon(
                  showSecret
                      ? Icons.help_outline_rounded
                      : Icons.emoji_events_rounded,
                  color: unlocked ? color : scheme.onSurfaceVariant,
                  size: 24,
                ),
              ],
            ),
            AppSpacing.gapSm,
            Text(
              showSecret
                  ? l10n.secretAchievement
                  : l10n.achievementName(a.id, a.name),
              style: text.labelMedium?.copyWith(
                color: unlocked ? scheme.onSurface : null,
              ),
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            Text(
              unlocked
                  ? l10n.rarity(a.rarity)
                  : '${(a.progress * 100).round()}%',
              style: text.labelSmall?.copyWith(color: color),
            ),
          ],
        ),
      ),
    );
  }
}
