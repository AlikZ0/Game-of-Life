import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_spacing.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/widgets/primary_button.dart';
import '../providers/auth_providers.dart';

/// Password reset in two steps: ask for a code by email, then set a new
/// password with it.
class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() =>
      _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _codeSent = false;
  bool _busy = false;

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final l10n = AppLocalizations.of(context);
    final repository = ref.read(authRepositoryProvider);
    final sending = !_codeSent;
    setState(() => _busy = true);
    final ok = await runAction(context, () async {
      final result = sending
          ? await repository.requestPasswordReset(_email.text.trim())
          : await repository.resetPassword(
              email: _email.text.trim(),
              code: _code.text.trim(),
              password: _password.text,
            );
      if (result.errorOrNull case final error?) throw error;
    }, success: sending ? l10n.resetCodeSent : l10n.passwordChanged);
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (ok) _codeSent = true;
    });
    if (ok && !sending) context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.resetPasswordTitle)),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.xxl),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  _codeSent
                      ? l10n.resetPasswordCodeHint
                      : l10n.resetPasswordEmailHint,
                  style: text.bodyMedium,
                ),
                AppSpacing.vXl,
                TextFormField(
                  controller: _email,
                  enabled: !_codeSent,
                  keyboardType: TextInputType.emailAddress,
                  autofillHints: const [AutofillHints.email],
                  decoration: InputDecoration(
                    labelText: l10n.email,
                    prefixIcon: const Icon(Icons.mail_outline_rounded),
                  ),
                  validator: (v) =>
                      (v ?? '').contains('@') ? null : l10n.emailInvalid,
                ),
                if (_codeSent) ...[
                  AppSpacing.vLg,
                  TextFormField(
                    controller: _code,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    maxLength: 6,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    decoration: InputDecoration(
                      labelText: l10n.resetCode,
                      prefixIcon: const Icon(Icons.pin_outlined),
                    ),
                    validator: (v) =>
                        (v ?? '').length == 6 ? null : l10n.resetCodeInvalid,
                  ),
                  AppSpacing.vSm,
                  TextFormField(
                    controller: _password,
                    obscureText: true,
                    autofillHints: const [AutofillHints.newPassword],
                    decoration: InputDecoration(
                      labelText: l10n.newPassword,
                      prefixIcon: const Icon(Icons.lock_outline_rounded),
                    ),
                    validator: (v) =>
                        (v ?? '').length < 8 ? l10n.passwordTooShort : null,
                  ),
                ],
                AppSpacing.vXxl,
                PrimaryButton(
                  label: _codeSent ? l10n.savePassword : l10n.sendCode,
                  isLoading: _busy,
                  onPressed: _submit,
                ),
                if (_codeSent)
                  TextButton(
                    onPressed: () => setState(() => _codeSent = false),
                    child: Text(l10n.resetStartOver),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
