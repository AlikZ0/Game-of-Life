import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import 'core/l10n/locale_controller.dart';
import 'core/router/app_router.dart';
import 'core/theme/app_theme.dart';
import 'core/theme/theme_controller.dart';
import 'l10n/app_localizations.dart';

/// Root widget. Wires the theme + router. Theme mode and locale are
/// preferences that persist between launches.
class LifeQuestApp extends ConsumerWidget {
  const LifeQuestApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    final themeMode = ref.watch(themeModeProvider);
    final locale = ref.watch(localeProvider); // null → follow system

    return MaterialApp.router(
      title: 'Life Quest',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      darkTheme: AppTheme.dark,
      themeMode: themeMode,
      locale: locale,
      // Numbers and dates follow the language of the interface.
      builder: (context, child) {
        Intl.defaultLocale = Localizations.localeOf(context).toString();
        return _PhoneWidth(child: child!);
      },
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      routerConfig: router,
    );
  }
}

/// Keeps the phone layout in a centred column on tablets and desktops.
class _PhoneWidth extends StatelessWidget {
  const _PhoneWidth({required this.child});

  static const double _max = 720;

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    // The same tree at every width, so that resizing keeps the open screen.
    return ColoredBox(
      color: Theme.of(context).scaffoldBackgroundColor,
      child: Center(
        child: SizedBox(
          width: math.min(_max, media.size.width),
          child: MediaQuery(
            data: media.copyWith(
              size: Size(math.min(_max, media.size.width), media.size.height),
            ),
            child: ClipRect(child: child),
          ),
        ),
      ),
    );
  }
}
