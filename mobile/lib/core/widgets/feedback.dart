import 'package:flutter/material.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../l10n/labels.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

void showMessage(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

/// Runs [action] and tells the user how it went. Returns whether it succeeded.
Future<bool> runAction(
  BuildContext context,
  Future<void> Function() action, {
  String? success,
}) async {
  // Looked up first: the screen may be gone by the time the action ends.
  final messenger = ScaffoldMessenger.of(context);
  final l10n = AppLocalizations.of(context);
  void show(String text) => messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));
  try {
    await action();
    if (success != null) show(success);
    return true;
  } catch (e) {
    show(l10n.errorText(e));
    return false;
  }
}

Future<bool> confirm(
  BuildContext context, {
  required String title,
  String? body,
  required String action,
  bool destructive = false,
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: body == null ? null : Text(body),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(AppLocalizations.of(context).cancel),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(
              action,
              style: destructive
                  ? const TextStyle(color: AppColors.danger)
                  : null,
            ),
          ),
        ],
      ),
    ) ??
    false;

/// A form in a bottom sheet that stays above the keyboard.
Future<T?> showFormSheet<T>(BuildContext context, Widget child) =>
    showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (context) => Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.xxl),
          child: child,
        ),
      ),
    );
