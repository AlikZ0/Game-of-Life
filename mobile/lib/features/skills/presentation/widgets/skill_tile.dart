import 'package:flutter/material.dart';

import '../../../../core/theme/app_spacing.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../core/widgets/xp_bar.dart';
import '../../domain/entities/skill.dart';
import '../../../../core/l10n/labels.dart';
import 'package:life_quest/l10n/app_localizations.dart';

/// A skill row: colored icon badge, name, level, and a progress bar.
class SkillTile extends StatelessWidget {
  const SkillTile({super.key, required this.skill});
  final Skill skill;

  /// Icon names of the API's skill catalog.
  static const _iconMap = <String, IconData>{
    'code': Icons.code_rounded,
    'dumbbell': Icons.fitness_center_rounded,
    'book': Icons.menu_book_rounded,
    'language': Icons.translate_rounded,
    'briefcase': Icons.business_center_rounded,
    'coins': Icons.savings_rounded,
    'crown': Icons.groups_rounded,
    'shield': Icons.self_improvement_rounded,
  };

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final l10n = AppLocalizations.of(context);
    final icon = _iconMap[skill.icon] ?? Icons.bolt_rounded;

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: AppRadius.rLg,
        border: Border.all(color: scheme.outline),
      ),
      child: Row(
        children: [
          Container(
            height: 46,
            width: 46,
            decoration: BoxDecoration(
              color: skill.color.withValues(alpha: 0.16),
              borderRadius: AppRadius.rMd,
            ),
            child: Icon(icon, color: skill.color),
          ),
          AppSpacing.hMd,
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        l10n.skillName(skill.key),
                        style: text.titleSmall,
                      ),
                    ),
                    Text(
                      l10n.levelShort(skill.level),
                      style: text.labelMedium?.copyWith(color: skill.color),
                    ),
                  ],
                ),
                AppSpacing.gapSm,
                XpBar(
                  value: skill.progress,
                  height: 8,
                  gradient: LinearGradient(
                    colors: [skill.color, skill.color.withValues(alpha: 0.6)],
                  ),
                ),
                AppSpacing.gapXs,
                Text(
                  '${Formatters.count(skill.xp)} / ${Formatters.count(skill.xpForNextLevel)} XP',
                  style: text.labelSmall,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
