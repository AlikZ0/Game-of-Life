import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:life_quest/l10n/app_localizations.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../core/config/env.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/widgets/primary_button.dart';
import '../../../battle_pass/presentation/providers/battle_pass_providers.dart';
import '../../../subscription/store_purchases.dart';
import '../../../subscription/subscription_repository.dart';

/// Premium: what it gives and how to get it. In the mobile apps it is sold by
/// the App Store / Google Play, on the web by the hosted payment page.
class PaywallScreen extends ConsumerStatefulWidget {
  const PaywallScreen({super.key});

  @override
  ConsumerState<PaywallScreen> createState() => _PaywallScreenState();
}

class _PaywallScreenState extends ConsumerState<PaywallScreen>
    with WidgetsBindingObserver {
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    ref.read(storePurchasesProvider).errors.listen((e) {
      if (mounted) {
        showMessage(context, AppLocalizations.of(context).errorText(e));
      }
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Back from the payment page.
    if (state == AppLifecycleState.resumed) {
      ref.invalidate(subscriptionProvider);
    }
  }

  Future<void> _run(Future<void> Function() action, {String? success}) async {
    setState(() => _busy = true);
    await runAction(context, action, success: success);
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _checkout() async {
    final result = await ref.read(subscriptionRepositoryProvider).checkout();
    final url = result.fold(onSuccess: (u) => u, onFailure: (e) => throw e);
    await launchUrl(url, mode: LaunchMode.externalApplication);
  }

  Future<void> _cancel() async {
    final l10n = AppLocalizations.of(context);
    final sure = await confirm(
      context,
      title: l10n.cancelSubscriptionTitle,
      body: l10n.cancelSubscriptionBody,
      action: l10n.cancelSubscription,
      destructive: true,
    );
    if (!sure) return;
    await _run(() async {
      final result = await ref.read(subscriptionRepositoryProvider).cancel();
      if (result.errorOrNull case final error?) throw error;
      ref.invalidate(subscriptionProvider);
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final subscription = ref.watch(subscriptionProvider);
    ref.listen(subscriptionProvider, (previous, next) {
      if (previous?.valueOrNull?.isPremium == false &&
          next.valueOrNull?.isPremium == true) {
        ref.invalidate(battlePassProvider);
      }
    });

    return Scaffold(
      body: Stack(
        children: [
          Container(
            height: 248,
            decoration: const BoxDecoration(gradient: AppColors.heroGradient),
          ),
          SafeArea(
            child: Column(
              children: [
                Align(
                  alignment: Alignment.centerRight,
                  child: IconButton(
                    icon: const Icon(Icons.close_rounded, color: Colors.white),
                    tooltip: l10n.close,
                    onPressed: () => Navigator.of(context).maybePop(),
                  ),
                ),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.xxl,
                    ),
                    children: [
                      const Icon(
                        Icons.workspace_premium_rounded,
                        color: Colors.white,
                        size: 64,
                      ),
                      AppSpacing.vMd,
                      Text(
                        l10n.premiumTitle,
                        style: text.headlineLarge?.copyWith(
                          color: Colors.white,
                        ),
                        textAlign: TextAlign.center,
                      ),
                      AppSpacing.gapXs,
                      Text(
                        l10n.premiumSubtitle,
                        style: text.bodyMedium?.copyWith(color: Colors.white70),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: AppSpacing.huge),
                      _Perk(
                        l10n.perkBattlePass,
                        Icons.workspace_premium_rounded,
                      ),
                      _Perk(l10n.perkCoach, Icons.auto_awesome_rounded),
                      _Perk(l10n.perkFreezes, Icons.ac_unit_rounded),
                      AppSpacing.vXl,
                      ...subscription.when(
                        loading: () => const [
                          Center(child: CircularProgressIndicator()),
                        ],
                        error: (e, _) => [
                          Text(l10n.errorText(e), textAlign: TextAlign.center),
                          TextButton(
                            onPressed: () =>
                                ref.invalidate(subscriptionProvider),
                            child: Text(l10n.retry),
                          ),
                        ],
                        data: (s) => s.isPremium ? _current(s) : _offers(),
                      ),
                      AppSpacing.vXl,
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _current(Subscription s) {
    final l10n = AppLocalizations.of(context);
    final date = s.renewsAt == null
        ? ''
        : DateFormat.yMMMd(l10n.localeName).format(s.renewsAt!.toLocal());
    return [
      ListTile(
        leading: const Icon(Icons.verified_rounded, color: AppColors.success),
        title: Text(l10n.premiumActive),
        subtitle: date.isEmpty
            ? null
            : Text(
                s.cancelled || s.provider == null
                    ? l10n.premiumUntil(date)
                    : l10n.premiumRenews(date),
              ),
      ),
      if (s.canCancelHere)
        TextButton(
          onPressed: _busy ? null : _cancel,
          child: Text(l10n.cancelSubscription),
        ),
      if (s.provider == 'APPLE_IAP' || s.provider == 'GOOGLE_PLAY')
        Text(l10n.errorManageInStore, textAlign: TextAlign.center),
    ];
  }

  List<Widget> _offers() {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    if (!StorePurchases.supported) {
      return [
        PrimaryButton(
          label: Env.webPremiumPrice.isEmpty
              ? l10n.getPremium
              : l10n.getPremiumFor(Env.webPremiumPrice),
          icon: Icons.auto_awesome_rounded,
          gradient: AppColors.goldGradient,
          isLoading: _busy,
          onPressed: () => _run(_checkout),
        ),
        AppSpacing.vMd,
        Text(
          l10n.cancelAnytime,
          style: text.labelSmall,
          textAlign: TextAlign.center,
        ),
      ];
    }
    final products = ref.watch(storeProductsProvider);
    final store = ref.read(storePurchasesProvider);
    return [
      ...products.when(
        loading: () => const [Center(child: CircularProgressIndicator())],
        error: (_, __) => [
          Text(l10n.errorUnavailable, textAlign: TextAlign.center),
        ],
        data: (list) => [
          if (list.isEmpty)
            Text(l10n.errorUnavailable, textAlign: TextAlign.center),
          for (final p in list) ...[
            PrimaryButton(
              label: '${p.title} · ${p.price}',
              gradient: AppColors.goldGradient,
              isLoading: _busy,
              onPressed: () => _run(() => store.buy(p)),
            ),
            AppSpacing.vMd,
          ],
        ],
      ),
      Text(
        l10n.storeTerms,
        style: text.labelSmall,
        textAlign: TextAlign.center,
      ),
      TextButton(
        onPressed: _busy ? null : () => _run(store.restore),
        child: Text(l10n.restorePurchases),
      ),
      if (Env.termsUrl.isNotEmpty)
        TextButton(
          onPressed: () => launchUrl(Uri.parse(Env.termsUrl)),
          child: Text(l10n.termsOfUse),
        ),
      if (Env.privacyPolicyUrl.isNotEmpty)
        TextButton(
          onPressed: () => launchUrl(Uri.parse(Env.privacyPolicyUrl)),
          child: Text(l10n.privacyPolicy),
        ),
    ];
  }
}

class _Perk extends StatelessWidget {
  const _Perk(this.label, this.icon);
  final String label;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.md),
    child: Row(
      children: [
        Container(
          height: 36,
          width: 36,
          decoration: BoxDecoration(
            color: AppColors.accent.withValues(alpha: 0.16),
            borderRadius: AppRadius.rMd,
          ),
          child: Icon(icon, color: AppColors.accent, size: 20),
        ),
        AppSpacing.hMd,
        Expanded(
          child: Text(label, style: Theme.of(context).textTheme.bodyLarge),
        ),
      ],
    ),
  );
}
