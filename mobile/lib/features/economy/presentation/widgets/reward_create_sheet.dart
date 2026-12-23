import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/widgets/primary_button.dart';
import '../providers/economy_providers.dart';

/// A new real-life reward for the shop.
class RewardCreateSheet extends ConsumerStatefulWidget {
  const RewardCreateSheet({super.key});

  @override
  ConsumerState<RewardCreateSheet> createState() => _RewardCreateSheetState();
}

class _RewardCreateSheetState extends ConsumerState<RewardCreateSheet> {
  final _formKey = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _cost = TextEditingController(text: '100');
  final _stock = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _title.dispose();
    _cost.dispose();
    _stock.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    final ok = await runAction(context, () async {
      final result = await ref
          .read(economyRepositoryProvider)
          .createReward(
            title: _title.text.trim(),
            goldCost: int.parse(_cost.text),
            stock: int.tryParse(_stock.text),
          );
      if (result.errorOrNull case final error?) throw error;
      ref.invalidate(shopRewardsProvider);
    });
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop();
    } else {
      setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    String? inRange(String? v, int max) {
      final n = int.tryParse(v ?? '') ?? 0;
      return n < 1 || n > max ? l10n.numberRange(1, max) : null;
    }

    return Form(
      key: _formKey,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.newReward,
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          AppSpacing.vLg,
          TextFormField(
            controller: _title,
            autofocus: true,
            maxLength: 80,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              labelText: l10n.rewardTitle,
              hintText: l10n.rewardTitleHint,
              counterText: '',
            ),
            validator: (v) =>
                (v ?? '').trim().length < 2 ? l10n.minChars(2) : null,
          ),
          AppSpacing.vLg,
          TextFormField(
            controller: _cost,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            decoration: InputDecoration(labelText: l10n.rewardCost),
            validator: (v) => inRange(v, 1000000),
          ),
          AppSpacing.vLg,
          TextFormField(
            controller: _stock,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            decoration: InputDecoration(labelText: l10n.rewardStock),
            validator: (v) => (v ?? '').isEmpty ? null : inRange(v, 10000),
          ),
          AppSpacing.vXxl,
          PrimaryButton(label: l10n.create, isLoading: _busy, onPressed: _save),
        ],
      ),
    );
  }
}
