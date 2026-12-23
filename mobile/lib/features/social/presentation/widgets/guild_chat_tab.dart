import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/l10n/labels.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../character/presentation/providers/character_providers.dart';
import '../../domain/entities/guild.dart';
import '../providers/social_providers.dart';

class GuildChatTab extends ConsumerStatefulWidget {
  const GuildChatTab({super.key, required this.guildId});
  final String guildId;

  @override
  ConsumerState<GuildChatTab> createState() => _GuildChatTabState();
}

class _GuildChatTabState extends ConsumerState<GuildChatTab> {
  final _input = TextEditingController();
  bool _sending = false;

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final body = _input.text.trim();
    if (body.isEmpty || _sending) return;
    setState(() => _sending = true);
    final ok = await runAction(
      context,
      () => ref.read(guildChatProvider(widget.guildId).notifier).send(body),
    );
    if (!mounted) return;
    setState(() => _sending = false);
    if (ok) _input.clear();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final messages = ref.watch(guildChatProvider(widget.guildId));
    final myId = ref.watch(myCharacterProvider).valueOrNull?.id;

    return Column(
      children: [
        Expanded(
          child: messages.when(
            loading: () => const LoadingView(),
            error: (e, _) => ErrorView(
              message: l10n.errorText(e),
              onRetry: () => ref.invalidate(guildChatProvider(widget.guildId)),
            ),
            data: (list) => list.isEmpty
                ? EmptyView(
                    title: l10n.chatEmpty,
                    icon: Icons.chat_bubble_outline_rounded,
                  )
                : ListView.builder(
                    reverse: true, // stays at the newest message
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    itemCount: list.length,
                    itemBuilder: (context, i) {
                      final m = list[list.length - 1 - i];
                      return _Bubble(message: m, mine: m.characterId == myId);
                    },
                  ),
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _input,
                    maxLength: 500,
                    textInputAction: TextInputAction.send,
                    onSubmitted: (_) => _send(),
                    decoration: InputDecoration(
                      hintText: l10n.chatHint,
                      counterText: '',
                    ),
                  ),
                ),
                AppSpacing.hSm,
                IconButton.filled(
                  onPressed: _sending ? null : _send,
                  tooltip: l10n.send,
                  icon: const Icon(Icons.send_rounded),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.message, required this.mine});
  final GuildMessage message;
  final bool mine;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final time = DateFormat.Hm().format(message.createdAt.toLocal());
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 320),
        margin: const EdgeInsets.only(bottom: AppSpacing.sm),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: mine
              ? AppColors.accent.withValues(alpha: 0.25)
              : scheme.surfaceContainerHighest,
          borderRadius: AppRadius.rMd,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              mine ? time : '${message.authorName} • $time',
              style: text.labelSmall,
            ),
            Text(
              message.body,
              style: text.bodyMedium?.copyWith(color: scheme.onSurface),
            ),
          ],
        ),
      ),
    );
  }
}
