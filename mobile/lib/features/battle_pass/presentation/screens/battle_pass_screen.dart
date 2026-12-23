import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/router/app_routes.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../domain/entities/battle_pass.dart';
import '../providers/battle_pass_providers.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/config/refresh.dart';

/// Battle pass track: a horizontally scrolling tier ladder with free + premium
/// reward rows and a premium upsell.
class BattlePassScreen extends ConsumerWidget {
  const BattlePassScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final pass = ref.watch(battlePassProvider);
    final l10n = AppLocalizations.of(context);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.battlePassTitle)),
      body: pass.when(
        loading: () => const LoadingView(),
        error: (e, _) => ErrorView(
          message: l10n.errorText(e),
          onRetry: () => ref.invalidate(battlePassProvider),
        ),
        data: (p) => Column(
          children: [
            _Header(pass: p),
            const Divider(height: 1),
            Expanded(child: _TierTrack(pass: p)),
            if (!p.isPremium)
              _PremiumUpsell(
                onTap: () => context.pushNamed(AppRoute.paywall.name),
              ),
          ],
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.pass});
  final BattlePass pass;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final l10n = AppLocalizations.of(context);
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Row(
        children: [
          Container(
            height: 48,
            width: 48,
            decoration: const BoxDecoration(
              gradient: AppColors.heroGradient,
              shape: BoxShape.circle,
            ),
            child: Center(
              child: Text(
                '${pass.currentTier}',
                style: text.titleMedium?.copyWith(color: Colors.white),
              ),
            ),
          ),
          AppSpacing.hMd,
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.seasonName(pass.seasonId, pass.seasonName),
                  style: text.titleMedium,
                ),
                Text(
                  l10n.endsIn(
                    l10n.countdown(pass.endAt.difference(DateTime.now())),
                  ),
                  style: text.labelSmall,
                ),
              ],
            ),
          ),
          if (pass.isPremium)
            Chip(
              backgroundColor: AppColors.gold,
              label: Text(
                l10n.premiumBadge,
                style: const TextStyle(
                  color: Colors.black,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _TierTrack extends ConsumerWidget {
  const _TierTrack({required this.pass});
  final BattlePass pass;

  Future<void> _claim(BuildContext context, WidgetRef ref, int tier) async {
    final l10n = AppLocalizations.of(context);
    await runAction(context, () async {
      final result = await ref
          .read(battlePassRepositoryProvider)
          .claimTier(tier);
      if (result.errorOrNull case final error?) throw error;
      refreshProgress(ref.invalidate);
    }, success: l10n.tierClaimed(tier));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (pass.tiers.isEmpty) {
      return EmptyView(
        title: AppLocalizations.of(context).battlePassNoSeason,
        icon: Icons.workspace_premium_rounded,
      );
    }
    return ListView.builder(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.all(AppSpacing.lg),
      itemCount: pass.tiers.length,
      itemBuilder: (context, i) {
        final t = pass.tiers[i];
        return _TierColumn(
          tier: t,
          pass: pass,
          onClaim: () => _claim(context, ref, t.tier),
        );
      },
    );
  }
}

class _TierColumn extends StatelessWidget {
  const _TierColumn({
    required this.tier,
    required this.pass,
    required this.onClaim,
  });

  final BattlePassTier tier;
  final BattlePass pass;
  final Future<void> Function() onClaim;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final reached = pass.currentTier >= tier.tier;
    final isPremium = pass.isPremium;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6),
      child: Column(
        children: [
          _RewardChip(
            reward: tier.freeReward,
            unlocked: reached,
            claimed: pass.claimedTiers.contains(tier.tier),
            accent: AppColors.secondary,
          ),
          AppSpacing.vMd,
          CircleAvatar(
            radius: 16,
            backgroundColor: reached
                ? AppColors.accent
                : Theme.of(context).colorScheme.surfaceContainerHighest,
            child: Text(
              '${tier.tier}',
              style: TextStyle(
                color: reached ? Colors.white : null,
                fontWeight: FontWeight.w700,
                fontSize: 12,
              ),
            ),
          ),
          AppSpacing.vMd,
          _RewardChip(
            reward: tier.premiumReward,
            unlocked: reached && isPremium,
            claimed: pass.claimedPremiumTiers.contains(tier.tier),
            accent: AppColors.gold,
            locked: !isPremium,
          ),
          AppSpacing.vMd,
          if (pass.canClaim(tier.tier))
            _ClaimButton(label: l10n.claim, onClaim: onClaim),
        ],
      ),
    );
  }
}

class _RewardChip extends StatelessWidget {
  const _RewardChip({
    required this.reward,
    required this.unlocked,
    required this.claimed,
    required this.accent,
    this.locked = false,
  });

  final TierReward? reward;
  final bool unlocked;
  final bool claimed;
  final Color accent;
  final bool locked;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final l10n = AppLocalizations.of(context);
    final (icon, label) = switch (reward) {
      null => (Icons.remove_rounded, ''),
      TierReward(type: 'xp', :final amount) => (
        Icons.bolt_rounded,
        '$amount XP',
      ),
      TierReward(type: 'gold', :final amount) => (
        Icons.paid_rounded,
        '$amount',
      ),
      final r => (Icons.card_giftcard_rounded, l10n.itemName(r.refKey, r.name)),
    };
    return Container(
      height: 92,
      width: 96,
      alignment: Alignment.center,
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: unlocked ? accent.withValues(alpha: 0.18) : scheme.surface,
        borderRadius: AppRadius.rMd,
        border: Border.all(color: unlocked ? accent : scheme.outline),
      ),
      child: locked
          ? Icon(Icons.lock_rounded, color: scheme.onSurfaceVariant, size: 20)
          : Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  claimed ? Icons.check_rounded : icon,
                  color: unlocked ? accent : scheme.onSurfaceVariant,
                  size: 20,
                ),
                const SizedBox(height: 2),
                Text(
                  label,
                  style: Theme.of(context).textTheme.labelSmall,
                  maxLines: 2,
                  textAlign: TextAlign.center,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
    );
  }
}

class _ClaimButton extends StatefulWidget {
  const _ClaimButton({required this.label, required this.onClaim});
  final String label;
  final Future<void> Function() onClaim;

  @override
  State<_ClaimButton> createState() => _ClaimButtonState();
}

class _ClaimButtonState extends State<_ClaimButton> {
  bool _busy = false;

  @override
  Widget build(BuildContext context) => FilledButton(
    onPressed: _busy
        ? null
        : () async {
            setState(() => _busy = true);
            await widget.onClaim();
            if (mounted) setState(() => _busy = false);
          },
    child: Text(widget.label),
  );
}

class _PremiumUpsell extends StatelessWidget {
  const _PremiumUpsell({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: GestureDetector(
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: const BoxDecoration(
              gradient: AppColors.goldGradient,
              borderRadius: AppRadius.rLg,
            ),
            child: Row(
              children: [
                const Icon(
                  Icons.workspace_premium_rounded,
                  color: Colors.black,
                ),
                AppSpacing.hMd,
                Expanded(
                  child: Text(
                    AppLocalizations.of(context).unlockPremiumTrack,
                    style: Theme.of(
                      context,
                    ).textTheme.titleSmall?.copyWith(color: Colors.black),
                  ),
                ),
                const Icon(Icons.chevron_right_rounded, color: Colors.black),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
