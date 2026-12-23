import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/primary_button.dart';
import '../../domain/entities/quest.dart';
import '../../domain/entities/quest_enums.dart';
import '../providers/quests_controller.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/theme/app_colors.dart';
import 'package:life_quest/l10n/app_localizations.dart';
import 'package:intl/intl.dart';
import '../../../bosses/presentation/providers/bosses_providers.dart';
import '../../../skills/domain/entities/skill.dart';
import '../../../bosses/domain/entities/boss.dart';

/// Create / edit bottom sheet for a quest. Bound to [QuestsController] for
/// persistence. Reward numbers are derived server-side from difficulty.
class QuestEditSheet extends ConsumerStatefulWidget {
  const QuestEditSheet({super.key, this.existing});
  final Quest? existing;

  static Future<void> show(BuildContext context, {Quest? existing}) =>
      showFormSheet<void>(context, QuestEditSheet(existing: existing));

  @override
  ConsumerState<QuestEditSheet> createState() => _QuestEditSheetState();
}

class _QuestEditSheetState extends ConsumerState<QuestEditSheet> {
  late final TextEditingController _title;
  late final TextEditingController _desc;
  late QuestCadence _cadence;
  late QuestDifficulty _difficulty;
  late String? _skillKey;
  late String? _bossId;
  late final Set<int> _days;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final q = widget.existing;
    _title = TextEditingController(text: q?.title ?? '');
    _desc = TextEditingController(text: q?.description ?? '');
    _cadence = q?.cadence ?? QuestCadence.daily;
    _difficulty = q?.difficulty ?? QuestDifficulty.medium;
    _skillKey = q?.skillKey;
    _bossId = q?.bossId;
    _days = {...?q?.daysOfWeek};
  }

  @override
  void dispose() {
    _title.dispose();
    _desc.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function(QuestsController) action) async {
    setState(() => _saving = true);
    final controller = ref.read(questsControllerProvider.notifier);
    final ok = await runAction(context, () => action(controller));
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop();
    } else {
      setState(() => _saving = false);
    }
  }

  Future<void> _save() async {
    if (_title.text.trim().length < 2) {
      showMessage(context, AppLocalizations.of(context).titleTooShort);
      return;
    }
    // A boss that has fallen meanwhile can't be attacked any more.
    final bosses = ref.read(bossesProvider).valueOrNull;
    final bossGone =
        bosses != null && !bosses.any((b) => b.id == _bossId && b.isActive);
    await _run(
      (controller) => controller.save(
        QuestDraft(
          id: widget.existing?.id,
          title: _title.text,
          description: _desc.text,
          cadence: _cadence,
          difficulty: _difficulty,
          skillKey: _skillKey,
          bossId: bossGone ? null : _bossId,
          daysOfWeek: [..._days],
        ),
      ),
    );
  }

  Future<void> _delete() async {
    final l10n = AppLocalizations.of(context);
    final sure = await confirm(
      context,
      title: l10n.deleteQuestTitle,
      body: l10n.deleteQuestBody,
      action: l10n.delete,
      destructive: true,
    );
    if (sure) await _run((c) => c.archive(widget.existing!.id));
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final l10n = AppLocalizations.of(context);
    final weekdays = DateFormat.E(l10n.localeName);
    final bosses = [
      for (final b in ref.watch(bossesProvider).valueOrNull ?? const <Boss>[])
        if (b.isActive) b,
    ];
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          widget.existing == null ? l10n.newQuest : l10n.editQuest,
          style: text.headlineMedium,
        ),
        AppSpacing.vXl,
        TextField(
          controller: _title,
          textCapitalization: TextCapitalization.sentences,
          maxLength: 120,
          decoration: InputDecoration(
            labelText: l10n.questTitle,
            hintText: l10n.questTitleHint,
            counterText: '',
          ),
        ),
        AppSpacing.vLg,
        TextField(
          controller: _desc,
          maxLines: 2,
          maxLength: 500,
          decoration: InputDecoration(
            labelText: l10n.questNotes,
            counterText: '',
          ),
        ),
        AppSpacing.vXl,
        Text(l10n.questCadence, style: text.titleSmall),
        AppSpacing.vSm,
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final c in QuestCadence.values)
              ChoiceChip(
                label: Text(l10n.cadence(c.apiValue)),
                selected: _cadence == c,
                onSelected: (_) => setState(() => _cadence = c),
              ),
          ],
        ),
        if (_cadence == QuestCadence.daily) ...[
          AppSpacing.vLg,
          Text(l10n.questWeekdays, style: text.titleSmall),
          AppSpacing.vSm,
          Wrap(
            spacing: AppSpacing.xs,
            runSpacing: AppSpacing.xs,
            children: [
              for (var day = 1; day <= 7; day++)
                FilterChip(
                  showCheckmark: false,
                  // 2024-01-01 was a Monday.
                  label: Text(weekdays.format(DateTime(2024, 1, day))),
                  selected: _days.isEmpty || _days.contains(day),
                  onSelected: (on) => setState(() {
                    if (_days.isEmpty) _days.addAll([1, 2, 3, 4, 5, 6, 7]);
                    on ? _days.add(day) : _days.remove(day);
                  }),
                ),
            ],
          ),
        ],
        AppSpacing.vLg,
        Text(l10n.questDifficulty, style: text.titleSmall),
        AppSpacing.vSm,
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final d in QuestDifficulty.values)
              ChoiceChip(
                label: Text(l10n.difficulty(d.apiValue)),
                selected: _difficulty == d,
                selectedColor: Color.alphaBlend(
                  d.color.withValues(alpha: 0.75),
                  Colors.black,
                ),
                onSelected: (_) => setState(() => _difficulty = d),
              ),
          ],
        ),
        AppSpacing.vLg,
        DropdownButtonFormField<String?>(
          initialValue: _skillKey,
          decoration: InputDecoration(labelText: l10n.questSkill),
          items: [
            DropdownMenuItem(value: null, child: Text(l10n.none)),
            for (final key in Skill.keys)
              DropdownMenuItem(value: key, child: Text(l10n.skillName(key))),
          ],
          onChanged: (key) => _skillKey = key,
        ),
        if (bosses.isNotEmpty) ...[
          AppSpacing.vLg,
          DropdownButtonFormField<String?>(
            initialValue: bosses.any((b) => b.id == _bossId) ? _bossId : null,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.questBoss),
            items: [
              DropdownMenuItem(value: null, child: Text(l10n.none)),
              for (final b in bosses)
                DropdownMenuItem(
                  value: b.id,
                  child: Text(b.name, overflow: TextOverflow.ellipsis),
                ),
            ],
            onChanged: (id) => _bossId = id,
          ),
        ],
        AppSpacing.vXxl,
        PrimaryButton(
          label: widget.existing == null ? l10n.createQuest : l10n.save,
          icon: Icons.check_rounded,
          isLoading: _saving,
          onPressed: _save,
        ),
        if (widget.existing != null)
          Center(
            child: TextButton.icon(
              onPressed: _saving ? null : _delete,
              icon: const Icon(
                Icons.delete_outline_rounded,
                color: AppColors.danger,
              ),
              label: Text(
                l10n.delete,
                style: const TextStyle(color: AppColors.danger),
              ),
            ),
          ),
      ],
    );
  }
}
