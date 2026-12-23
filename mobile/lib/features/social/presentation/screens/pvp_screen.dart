import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../domain/entities/pvp_challenge.dart';
import '../providers/social_providers.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import 'package:flutter/services.dart';
import '../../../character/presentation/providers/character_providers.dart';
import '../widgets/social_sheets.dart';

/// PvP arena: list of active duels with live score comparison.
class PvpScreen extends ConsumerWidget {
  const PvpScreen({super.key});

  Future<void> _create(BuildContext context, WidgetRef ref) async {
    final l10n = AppLocalizations.of(context);
    final me = ref.read(myCharacterProvider).valueOrNull?.id;
    final members = ref.read(myGuildProvider).valueOrNull?.members ?? const [];
    final sent = await showFormSheet<bool>(
      context,
      CreateDuelSheet(
        mates: [
          for (final m in members)
            if (m.characterId != me) m,
        ],
      ),
    );
    if (sent != true) return;
    ref.invalidate(pvpChallengesProvider);
    if (context.mounted) showMessage(context, l10n.challengeSent);
  }

  Future<void> _copyMyCode(BuildContext context, WidgetRef ref) async {
    final l10n = AppLocalizations.of(context);
    await runAction(context, () async {
      final me = await ref.read(myCharacterProvider.future);
      await Clipboard.setData(ClipboardData(text: me.id));
    }, success: l10n.playerCodeCopied);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final challenges = ref.watch(pvpChallengesProvider);
    ref.watch(myGuildProvider); // opponents for the form

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.pvpArenaTitle),
        actions: [
          IconButton(
            onPressed: () => _copyMyCode(context, ref),
            tooltip: l10n.copyPlayerCode,
            icon: const Icon(Icons.badge_outlined),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        heroTag: null,
        backgroundColor: AppColors.tertiary,
        onPressed: () => _create(context, ref),
        icon: const Icon(Icons.add_rounded, color: Colors.white),
        label: Text(
          l10n.newChallenge,
          style: const TextStyle(color: Colors.white),
        ),
      ),
      body: challenges.when(
        loading: () => const LoadingView(),
        error: (e, _) => ErrorView(
          message: l10n.errorText(e),
          onRetry: () => ref.invalidate(pvpChallengesProvider),
        ),
        data: (list) {
          if (list.isEmpty) {
            return EmptyView(
              title: l10n.duelsEmpty,
              subtitle: l10n.duelsEmptyHint,
              icon: Icons.sports_kabaddi_rounded,
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.lg,
              AppSpacing.lg,
              100,
            ),
            itemCount: list.length,
            separatorBuilder: (_, __) => AppSpacing.vLg,
            itemBuilder: (context, i) => _ChallengeCard(challenge: list[i]),
          );
        },
      ),
    );
  }
}

class _ChallengeCard extends ConsumerWidget {
  const _ChallengeCard({required this.challenge});
  final PvpChallenge challenge;

  Future<void> _answer(
    BuildContext context,
    WidgetRef ref, {
    required bool accept,
  }) => runAction(context, () async {
    final repository = ref.read(socialRepositoryProvider);
    final result = accept
        ? await repository.accept(challenge.id)
        : await repository.decline(challenge.id);
    if (result.errorOrNull case final error?) throw error;
    ref.invalidate(pvpChallengesProvider);
  });

  String _status(AppLocalizations l10n) {
    final c = challenge;
    if (c.isActive) {
      return l10n.endsIn(l10n.countdown(c.endAt.difference(DateTime.now())));
    }
    if (c.isPending) {
      return c.isChallenger ? l10n.duelWaiting : l10n.duelInvited;
    }
    if (!c.isFinished) return l10n.duelDeclined;
    return c.isDraw
        ? l10n.duelDraw
        : c.isWon
        ? l10n.duelWon
        : l10n.duelLost;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final c = challenge;
    final total = (c.myScore + c.theirScore).clamp(1, 1 << 31);

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: AppRadius.rLg,
        border: Border.all(color: Theme.of(context).colorScheme.outline),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  l10n.vsOpponent(c.opponentName),
                  style: text.titleSmall,
                ),
              ),
              Chip(label: Text(l10n.metric(c.metric))),
            ],
          ),
          AppSpacing.vMd,
          Row(
            children: [
              _Score(
                label: l10n.you,
                value: c.myScore,
                color: AppColors.accent,
                leading: true,
              ),
              Expanded(
                child: ClipRRect(
                  borderRadius: AppRadius.rPill,
                  child: Row(
                    children: [
                      Expanded(
                        flex: (c.myScore / total * 100).round().clamp(1, 100),
                        child: Container(height: 10, color: AppColors.accent),
                      ),
                      Expanded(
                        flex: (c.theirScore / total * 100).round().clamp(
                          1,
                          100,
                        ),
                        child: Container(height: 10, color: AppColors.tertiary),
                      ),
                    ],
                  ),
                ),
              ),
              _Score(
                label: c.opponentName,
                value: c.theirScore,
                color: AppColors.tertiary,
                leading: false,
              ),
            ],
          ),
          AppSpacing.vSm,
          Text(_status(l10n), style: text.labelSmall),
          if (c.isPending) ...[
            AppSpacing.vSm,
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: () => _answer(context, ref, accept: false),
                  child: Text(c.isChallenger ? l10n.withdraw : l10n.decline),
                ),
                if (!c.isChallenger)
                  FilledButton(
                    onPressed: () => _answer(context, ref, accept: true),
                    child: Text(l10n.accept),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _Score extends StatelessWidget {
  const _Score({
    required this.label,
    required this.value,
    required this.color,
    required this.leading,
  });
  final String label;
  final int value;
  final Color color;
  final bool leading;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final child = Column(
      crossAxisAlignment: leading
          ? CrossAxisAlignment.start
          : CrossAxisAlignment.end,
      children: [
        Text('$value', style: text.titleMedium?.copyWith(color: color)),
        Text(
          label,
          style: text.labelSmall,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
      ],
    );
    return SizedBox(width: 64, child: child);
  }
}
