import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../../character/presentation/providers/character_providers.dart';
import '../providers/economy_providers.dart';
import '../widgets/shop_reward_card.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import '../../domain/entities/shop_reward.dart';
import '../widgets/reward_create_sheet.dart';

/// Shop of user-defined real-life rewards, purchasable with earned gold.
class ShopScreen extends ConsumerWidget {
  const ShopScreen({super.key});

  Future<void> _redeem(
    BuildContext context,
    WidgetRef ref,
    ShopReward reward,
  ) async {
    final l10n = AppLocalizations.of(context);
    final sure = await confirm(
      context,
      title: l10n.redeemTitle(reward.title),
      body: l10n.redeemBody(Formatters.count(reward.goldCost)),
      action: l10n.redeem,
    );
    if (!sure || !context.mounted) return;
    await runAction(context, () async {
      final result = await ref
          .read(economyRepositoryProvider)
          .redeemReward(reward.id);
      if (result.errorOrNull case final error?) throw error;
      ref.invalidate(shopRewardsProvider);
      ref.invalidate(inventoryProvider);
      ref.invalidate(myCharacterProvider);
    }, success: l10n.rewardRedeemed);
  }

  Future<void> _delete(
    BuildContext context,
    WidgetRef ref,
    ShopReward reward,
  ) async {
    final l10n = AppLocalizations.of(context);
    final sure = await confirm(
      context,
      title: l10n.deleteRewardTitle(reward.title),
      action: l10n.delete,
      destructive: true,
    );
    if (!sure || !context.mounted) return;
    await runAction(context, () async {
      final result = await ref
          .read(economyRepositoryProvider)
          .deleteReward(reward.id);
      if (result.errorOrNull case final error?) throw error;
      ref.invalidate(shopRewardsProvider);
    });
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final rewards = ref.watch(shopRewardsProvider);
    final gold = ref.watch(myCharacterProvider).valueOrNull?.gold ?? 0;

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.quickShop),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: AppSpacing.lg),
            child: Row(
              children: [
                const Icon(Icons.paid_rounded, color: AppColors.gold, size: 20),
                const SizedBox(width: 4),
                Text(
                  Formatters.count(gold),
                  style: Theme.of(
                    context,
                  ).textTheme.titleSmall?.copyWith(color: AppColors.gold),
                ),
              ],
            ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        heroTag: null,
        onPressed: () =>
            showFormSheet<void>(context, const RewardCreateSheet()),
        icon: const Icon(Icons.add_rounded),
        label: Text(l10n.newReward),
      ),
      body: rewards.when(
        loading: () => const LoadingView(),
        error: (e, _) => ErrorView(
          message: l10n.errorText(e),
          onRetry: () => ref.invalidate(shopRewardsProvider),
        ),
        data: (list) {
          if (list.isEmpty) {
            return EmptyView(
              title: l10n.shopEmpty,
              subtitle: l10n.shopEmptyHint,
              icon: Icons.storefront_rounded,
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
            separatorBuilder: (_, __) => AppSpacing.vMd,
            itemBuilder: (context, i) {
              final r = list[i];
              return ShopRewardCard(
                reward: r,
                canAfford: gold >= r.goldCost,
                onRedeem: () => _redeem(context, ref, r),
                onDelete: () => _delete(context, ref, r),
              );
            },
          );
        },
      ),
    );
  }
}
