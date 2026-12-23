import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../domain/entities/inventory_item.dart';
import '../providers/economy_providers.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../character/presentation/providers/character_providers.dart';
import '../../../streaks/presentation/providers/streak_providers.dart';

/// Inventory of owned cosmetics, titles, coupons, and consumables.
class InventoryScreen extends ConsumerWidget {
  const InventoryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final inventory = ref.watch(inventoryProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.inventoryTitle)),
      body: inventory.when(
        loading: () => const LoadingView(),
        error: (e, _) => ErrorView(
          message: l10n.errorText(e),
          onRetry: () => ref.invalidate(inventoryProvider),
        ),
        data: (list) {
          if (list.isEmpty) {
            return EmptyView(
              title: l10n.inventoryEmpty,
              subtitle: l10n.inventoryEmptyHint,
              icon: Icons.backpack_rounded,
            );
          }
          return GridView.builder(
            padding: const EdgeInsets.all(AppSpacing.lg),
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 260,
              mainAxisSpacing: AppSpacing.md,
              crossAxisSpacing: AppSpacing.md,
              mainAxisExtent: 172,
            ),
            itemCount: list.length,
            itemBuilder: (context, i) => _ItemCard(item: list[i]),
          );
        },
      ),
    );
  }
}

class _ItemCard extends ConsumerWidget {
  const _ItemCard({required this.item});
  final InventoryItem item;

  Future<void> _equip(BuildContext context, WidgetRef ref) =>
      runAction(context, () async {
        final result = await ref
            .read(economyRepositoryProvider)
            .equip(item.id, equipped: !item.equipped);
        if (result.errorOrNull case final error?) throw error;
        ref.invalidate(inventoryProvider);
        ref.invalidate(myCharacterProvider);
      });

  Future<void> _use(BuildContext context, WidgetRef ref) async {
    final l10n = AppLocalizations.of(context);
    final name = l10n.itemName(item.refKey, item.name);
    final sure = await confirm(
      context,
      title: l10n.useItemTitle(name),
      action: l10n.use,
    );
    if (!sure || !context.mounted) return;
    await runAction(context, () async {
      final result = await ref.read(economyRepositoryProvider).use(item.id);
      if (result.errorOrNull case final error?) throw error;
      ref.invalidate(inventoryProvider);
      ref.invalidate(myCharacterProvider);
      ref.invalidate(streakProvider);
    }, success: l10n.itemUsed(name));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: AppRadius.rLg,
        border: Border.all(
          color: item.equipped ? AppColors.accent : scheme.outline,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(_iconFor(item.itemType), color: AppColors.accent),
              const Spacer(),
              if (item.quantity > 1)
                Text(
                  '×${item.quantity}',
                  style: text.titleSmall?.copyWith(color: AppColors.accent),
                ),
            ],
          ),
          const Spacer(),
          Text(
            l10n.itemName(item.refKey, item.name),
            style: text.titleSmall,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          Text(l10n.itemType(item.itemType), style: text.labelSmall),
          const Spacer(),
          if (item.isEquippable || item.isUsable)
            SizedBox(
              height: 32,
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 32),
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.md,
                  ),
                ),
                onPressed: () =>
                    item.isUsable ? _use(context, ref) : _equip(context, ref),
                child: Text(
                  item.isUsable
                      ? l10n.use
                      : item.equipped
                      ? l10n.unequip
                      : l10n.equip,
                ),
              ),
            ),
        ],
      ),
    );
  }

  IconData _iconFor(String type) {
    if (type.startsWith('COSMETIC')) return Icons.palette_rounded;
    if (type == 'TITLE') return Icons.military_tech_rounded;
    if (type == 'REWARD_COUPON') return Icons.confirmation_number_rounded;
    return Icons.science_rounded;
  }
}
