import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/widgets/primary_button.dart';
import '../providers/bosses_providers.dart';

/// Turns a big goal into a boss: name, size and an optional deadline.
class BossCreateSheet extends ConsumerStatefulWidget {
  const BossCreateSheet({super.key});

  @override
  ConsumerState<BossCreateSheet> createState() => _BossCreateSheetState();
}

class _BossCreateSheetState extends ConsumerState<BossCreateSheet> {
  final _name = TextEditingController();
  final _description = TextEditingController();
  int _maxHp = 500;
  DateTime? _deadline;
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _pickDeadline() async {
    final now = DateTime.now();
    final day = await showDatePicker(
      context: context,
      initialDate: _deadline ?? now.add(const Duration(days: 30)),
      firstDate: now.add(const Duration(days: 1)),
      lastDate: now.add(const Duration(days: 365 * 3)),
    );
    // The deadline day itself still counts.
    if (day != null) {
      setState(
        () => _deadline = DateTime(day.year, day.month, day.day, 23, 59),
      );
    }
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context);
    if (_name.text.trim().length < 2) {
      showMessage(context, l10n.titleTooShort);
      return;
    }
    setState(() => _busy = true);
    final ok = await runAction(context, () async {
      final result = await ref
          .read(bossRepositoryProvider)
          .createBoss(
            name: _name.text.trim(),
            description: _description.text.trim(),
            maxHp: _maxHp,
            deadline: _deadline,
          );
      if (result.errorOrNull case final error?) throw error;
      ref.invalidate(bossesProvider);
    });
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop();
      showMessage(context, l10n.bossCreatedHint);
    } else {
      setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final sizes = {
      150: l10n.bossSmall,
      500: l10n.bossMedium,
      1500: l10n.bossLarge,
      5000: l10n.bossHuge,
    };
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(l10n.summonBoss, style: text.headlineMedium),
        AppSpacing.vLg,
        TextField(
          controller: _name,
          autofocus: true,
          maxLength: 80,
          textCapitalization: TextCapitalization.sentences,
          decoration: InputDecoration(
            labelText: l10n.bossName,
            hintText: l10n.bossNameHint,
            counterText: '',
          ),
        ),
        AppSpacing.vLg,
        TextField(
          controller: _description,
          maxLength: 500,
          maxLines: 2,
          decoration: InputDecoration(
            labelText: l10n.descriptionOptional,
            counterText: '',
          ),
        ),
        AppSpacing.vLg,
        Text(l10n.bossSize, style: text.titleSmall),
        AppSpacing.vSm,
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final MapEntry(key: hp, value: label) in sizes.entries)
              ChoiceChip(
                label: Text('$label · $hp HP'),
                selected: _maxHp == hp,
                onSelected: (_) => setState(() => _maxHp = hp),
              ),
          ],
        ),
        AppSpacing.vSm,
        Text(l10n.bossSizeHint, style: text.bodySmall),
        AppSpacing.vLg,
        OutlinedButton.icon(
          onPressed: _pickDeadline,
          icon: const Icon(Icons.event_rounded),
          label: Text(
            _deadline == null
                ? l10n.bossDeadline
                : DateFormat.yMMMd(l10n.localeName).format(_deadline!),
          ),
        ),
        AppSpacing.vXxl,
        PrimaryButton(
          label: l10n.summonBoss,
          isLoading: _busy,
          onPressed: _save,
        ),
      ],
    );
  }
}
