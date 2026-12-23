import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/l10n/locale_controller.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../auth/presentation/providers/auth_controller.dart';
import '../../../../core/config/env.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/push/push_service.dart';
import '../../../../core/theme/theme_controller.dart';
import '../../../../core/theme/app_colors.dart';
import 'package:url_launcher/url_launcher.dart';

/// Settings: appearance, notifications, account, and about.
class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  Future<void> _toggleReminders(bool on) async {
    final l10n = AppLocalizations.of(context);
    final push = ref.read(pushServiceProvider);
    await runAction(context, () async {
      if (!on) return push.disable();
      final allowed = await push.enable();
      if (!allowed && mounted) showMessage(context, l10n.notificationsBlocked);
    });
    if (mounted) setState(() {});
  }

  Future<void> _deleteAccount() async {
    final password = await showDialog<String>(
      context: context,
      builder: (_) => const _DeleteAccountDialog(),
    );
    if (password == null || !mounted) return;
    await runAction(
      context,
      () => ref
          .read(authControllerProvider.notifier)
          .deleteAccount(password.isEmpty ? null : password),
      success: AppLocalizations.of(context).accountDeleted,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final themeMode = ref.watch(themeModeProvider);
    final localeCode = ref.watch(localeProvider)?.languageCode; // null → system
    final email = ref.watch(authControllerProvider).user?.email ?? '—';

    return Scaffold(
      appBar: AppBar(title: Text(l10n.settingsTitle)),
      body: ListView(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
        children: [
          _SectionHeader(l10n.sectionAppearance),
          ListTile(
            leading: const Icon(Icons.dark_mode_rounded),
            title: Text(l10n.theme),
            trailing: DropdownButton<ThemeMode>(
              value: themeMode,
              underline: const SizedBox.shrink(),
              items: [
                DropdownMenuItem(
                  value: ThemeMode.system,
                  child: Text(l10n.themeSystem),
                ),
                DropdownMenuItem(
                  value: ThemeMode.dark,
                  child: Text(l10n.themeDark),
                ),
                DropdownMenuItem(
                  value: ThemeMode.light,
                  child: Text(l10n.themeLight),
                ),
              ],
              onChanged: (value) {
                if (value != null) {
                  ref.read(themeModeProvider.notifier).setMode(value);
                }
              },
            ),
          ),
          ListTile(
            leading: const Icon(Icons.language_rounded),
            title: Text(l10n.language),
            trailing: DropdownButton<String?>(
              value: localeCode,
              underline: const SizedBox.shrink(),
              items: [
                DropdownMenuItem(value: null, child: Text(l10n.languageSystem)),
                const DropdownMenuItem(value: 'en', child: Text('English')),
                const DropdownMenuItem(value: 'ru', child: Text('Русский')),
                const DropdownMenuItem(value: 'uk', child: Text('Українська')),
                const DropdownMenuItem(value: 'pt', child: Text('Português')),
              ],
              onChanged: (value) =>
                  ref.read(localeProvider.notifier).setLocale(value),
            ),
          ),
          if (Env.pushConfigured) ...[
            _SectionHeader(l10n.sectionNotifications),
            SwitchListTile(
              secondary: const Icon(Icons.notifications_rounded),
              title: Text(l10n.questReminders),
              subtitle: Text(l10n.questRemindersSubtitle),
              value: ref.watch(pushServiceProvider).enabled,
              onChanged: _toggleReminders,
            ),
          ],
          _SectionHeader(l10n.sectionAccount),
          ListTile(
            leading: const Icon(Icons.mail_outline_rounded),
            title: Text(l10n.email),
            subtitle: Text(email),
          ),
          ListTile(
            leading: const Icon(Icons.logout_rounded),
            title: Text(l10n.logout),
            onTap: () => ref.read(authControllerProvider.notifier).logout(),
          ),
          ListTile(
            leading: const Icon(
              Icons.delete_forever_rounded,
              color: AppColors.danger,
            ),
            title: Text(
              l10n.deleteAccount,
              style: const TextStyle(color: AppColors.danger),
            ),
            onTap: _deleteAccount,
          ),
          _SectionHeader(l10n.sectionAbout),
          ListTile(
            leading: const Icon(Icons.info_outline_rounded),
            title: Text(l10n.version),
            subtitle: const Text('1.0.0 (1)'),
          ),
          if (Env.privacyPolicyUrl.isNotEmpty)
            ListTile(
              leading: const Icon(Icons.privacy_tip_outlined),
              title: Text(l10n.privacyPolicy),
              trailing: const Icon(Icons.open_in_new_rounded, size: 18),
              onTap: () => launchUrl(Uri.parse(Env.privacyPolicyUrl)),
            ),
          if (Env.termsUrl.isNotEmpty)
            ListTile(
              leading: const Icon(Icons.description_outlined),
              title: Text(l10n.termsOfUse),
              trailing: const Icon(Icons.open_in_new_rounded, size: 18),
              onTap: () => launchUrl(Uri.parse(Env.termsUrl)),
            ),
        ],
      ),
    );
  }
}

/// Asks for the password; pops it, or an empty string for accounts that sign
/// in through Google or Apple.
class _DeleteAccountDialog extends StatefulWidget {
  const _DeleteAccountDialog();

  @override
  State<_DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends State<_DeleteAccountDialog> {
  final _password = TextEditingController();

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return AlertDialog(
      title: Text(l10n.deleteAccountTitle),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.deleteAccountBody),
          AppSpacing.vLg,
          TextField(
            controller: _password,
            obscureText: true,
            decoration: InputDecoration(
              labelText: l10n.password,
              helperText: l10n.deleteAccountPasswordHint,
              helperMaxLines: 2,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(l10n.cancel),
        ),
        TextButton(
          onPressed: () => Navigator.pop(context, _password.text),
          child: Text(
            l10n.deleteAccount,
            style: const TextStyle(color: AppColors.danger),
          ),
        ),
      ],
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader(this.title);
  final String title;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.sm,
      ),
      child: Text(
        title.toUpperCase(),
        style: Theme.of(
          context,
        ).textTheme.labelSmall?.copyWith(letterSpacing: 1),
      ),
    );
  }
}
