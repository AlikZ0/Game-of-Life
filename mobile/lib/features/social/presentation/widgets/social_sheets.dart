import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/l10n/labels.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/utils/result.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/widgets/primary_button.dart';
import '../../domain/entities/guild.dart';
import '../providers/social_providers.dart';

/// Shared frame of the short forms below: title, fields, submit button.
/// [onSubmit] throws to keep the sheet open and show the error.
class _SheetForm extends StatefulWidget {
  const _SheetForm({
    required this.title,
    required this.submitLabel,
    required this.onSubmit,
    required this.children,
  });

  final String title;
  final String submitLabel;
  final Future<void> Function() onSubmit;
  final List<Widget> children;

  @override
  State<_SheetForm> createState() => _SheetFormState();
}

class _SheetFormState extends State<_SheetForm> {
  final _formKey = GlobalKey<FormState>();
  bool _busy = false;

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    final ok = await runAction(context, widget.onSubmit);
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop(true);
    } else {
      setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Form(
    key: _formKey,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(widget.title, style: Theme.of(context).textTheme.headlineMedium),
        for (final child in widget.children) ...[AppSpacing.vLg, child],
        AppSpacing.vXxl,
        PrimaryButton(
          label: widget.submitLabel,
          isLoading: _busy,
          onPressed: _submit,
        ),
      ],
    ),
  );
}

void _check(Result<void> result) {
  if (result.errorOrNull case final error?) throw error;
}

class CreateGuildSheet extends ConsumerStatefulWidget {
  const CreateGuildSheet({super.key});

  @override
  ConsumerState<CreateGuildSheet> createState() => _CreateGuildSheetState();
}

class _CreateGuildSheetState extends ConsumerState<CreateGuildSheet> {
  final _name = TextEditingController();
  final _tag = TextEditingController();
  final _description = TextEditingController();
  bool _isPublic = true;

  @override
  void dispose() {
    _name.dispose();
    _tag.dispose();
    _description.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return _SheetForm(
      title: l10n.createGuild,
      submitLabel: l10n.create,
      onSubmit: () async => _check(
        await ref
            .read(socialRepositoryProvider)
            .createGuild(
              name: _name.text.trim(),
              tag: _tag.text.trim(),
              description: _description.text.trim(),
              isPublic: _isPublic,
            ),
      ),
      children: [
        TextFormField(
          controller: _name,
          maxLength: 40,
          decoration: InputDecoration(
            labelText: l10n.guildName,
            counterText: '',
          ),
          validator: (v) =>
              (v ?? '').trim().length < 3 ? l10n.minChars(3) : null,
        ),
        TextFormField(
          controller: _tag,
          maxLength: 5,
          textCapitalization: TextCapitalization.characters,
          decoration: InputDecoration(
            labelText: l10n.guildTag,
            counterText: '',
          ),
          validator: (v) =>
              RegExp(
                r'^[\p{L}\p{N}]{2,5}$',
                unicode: true,
              ).hasMatch((v ?? '').trim())
              ? null
              : l10n.guildTagRule,
        ),
        TextFormField(
          controller: _description,
          maxLength: 300,
          maxLines: 2,
          decoration: InputDecoration(
            labelText: l10n.descriptionOptional,
            counterText: '',
          ),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l10n.guildPublic),
          subtitle: Text(l10n.guildPublicHint),
          value: _isPublic,
          onChanged: (v) => setState(() => _isPublic = v),
        ),
      ],
    );
  }
}

class JoinByCodeSheet extends ConsumerStatefulWidget {
  const JoinByCodeSheet({super.key});

  @override
  ConsumerState<JoinByCodeSheet> createState() => _JoinByCodeSheetState();
}

class _JoinByCodeSheetState extends ConsumerState<JoinByCodeSheet> {
  final _code = TextEditingController();

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return _SheetForm(
      title: l10n.joinByCode,
      submitLabel: l10n.join,
      onSubmit: () async => _check(
        await ref.read(socialRepositoryProvider).joinByCode(_code.text.trim()),
      ),
      children: [
        TextFormField(
          controller: _code,
          autofocus: true,
          maxLength: 32,
          decoration: InputDecoration(
            labelText: l10n.inviteCode,
            counterText: '',
          ),
          validator: (v) =>
              (v ?? '').trim().length < 4 ? l10n.minChars(4) : null,
        ),
      ],
    );
  }
}

class CreateMissionSheet extends ConsumerStatefulWidget {
  const CreateMissionSheet({super.key, required this.guildId});
  final String guildId;

  @override
  ConsumerState<CreateMissionSheet> createState() => _CreateMissionSheetState();
}

class _CreateMissionSheetState extends ConsumerState<CreateMissionSheet> {
  final _title = TextEditingController();
  final _target = TextEditingController(text: '1000');
  String _metric = 'XP';

  @override
  void dispose() {
    _title.dispose();
    _target.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return _SheetForm(
      title: l10n.newMission,
      submitLabel: l10n.create,
      onSubmit: () async => _check(
        await ref
            .read(socialRepositoryProvider)
            .createMission(
              widget.guildId,
              title: _title.text.trim(),
              metric: _metric,
              target: int.parse(_target.text),
            ),
      ),
      children: [
        TextFormField(
          controller: _title,
          maxLength: 120,
          decoration: InputDecoration(
            labelText: l10n.questTitle,
            counterText: '',
          ),
          validator: (v) =>
              (v ?? '').trim().length < 3 ? l10n.minChars(3) : null,
        ),
        MetricPicker(
          value: _metric,
          onChanged: (m) => setState(() => _metric = m),
        ),
        TextFormField(
          controller: _target,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          decoration: InputDecoration(labelText: l10n.missionTarget),
          validator: (v) {
            final n = int.tryParse(v ?? '') ?? 0;
            return n < 1 || n > 1000000 ? l10n.numberRange(1, 1000000) : null;
          },
        ),
      ],
    );
  }
}

/// Starts a duel with a guild mate or with anyone whose player code is known.
class CreateDuelSheet extends ConsumerStatefulWidget {
  const CreateDuelSheet({super.key, this.mates = const []});
  final List<GuildMember> mates;

  @override
  ConsumerState<CreateDuelSheet> createState() => _CreateDuelSheetState();
}

class _CreateDuelSheetState extends ConsumerState<CreateDuelSheet> {
  final _code = TextEditingController();
  String? _mate;
  String _metric = 'XP';

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return _SheetForm(
      title: l10n.newChallenge,
      submitLabel: l10n.sendChallenge,
      onSubmit: () async => _check(
        await ref
            .read(socialRepositoryProvider)
            .challenge(_mate ?? _code.text.trim(), _metric),
      ),
      children: [
        Text(l10n.duelHint, style: Theme.of(context).textTheme.bodySmall),
        if (widget.mates.isNotEmpty)
          DropdownButtonFormField<String?>(
            initialValue: _mate,
            decoration: InputDecoration(labelText: l10n.guildMate),
            items: [
              DropdownMenuItem(value: null, child: Text(l10n.byPlayerCode)),
              for (final m in widget.mates)
                DropdownMenuItem(value: m.characterId, child: Text(m.name)),
            ],
            onChanged: (id) => setState(() => _mate = id),
          ),
        if (_mate == null)
          TextFormField(
            controller: _code,
            maxLength: 64,
            decoration: InputDecoration(
              labelText: l10n.playerCode,
              helperText: l10n.playerCodeHint,
              helperMaxLines: 2,
              counterText: '',
            ),
            validator: (v) =>
                (v ?? '').trim().isEmpty ? l10n.fieldRequired : null,
          ),
        MetricPicker(
          value: _metric,
          onChanged: (m) => setState(() => _metric = m),
        ),
      ],
    );
  }
}

class MetricPicker extends StatelessWidget {
  const MetricPicker({super.key, required this.value, required this.onChanged});
  final String value;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: AppSpacing.sm,
    children: [
      for (final m in const ['XP', 'QUESTS_COMPLETED'])
        ChoiceChip(
          label: Text(AppLocalizations.of(context).metric(m)),
          selected: m == value,
          onSelected: (_) => onChanged(m),
        ),
    ],
  );
}
