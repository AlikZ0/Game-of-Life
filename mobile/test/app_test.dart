import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:life_quest/app.dart';
import 'package:life_quest/core/config/di.dart';
import 'package:life_quest/core/l10n/labels.dart';
import 'package:life_quest/core/network/api_exception.dart';
import 'package:life_quest/core/network/dio_client.dart';
import 'package:life_quest/core/realtime/realtime_client.dart';
import 'package:life_quest/core/router/app_routes.dart';
import 'package:life_quest/core/storage/local_store.dart';
import 'package:life_quest/features/quests/presentation/widgets/quest_card.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import 'support/fake_api.dart';

/// Opens the real app on the demo account's data. A layout overflow or an
/// exception on any screen fails the test.
void main() {
  late LocalStore store;

  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    // The default test font is far wider than the real ones.
    for (final (family, prefix) in [
      ('Manrope', 'Manrope'),
      ('Inter', 'Inter'),
    ]) {
      final loader = FontLoader(family);
      for (final file in Directory('assets/fonts').listSync()) {
        final name = file.uri.pathSegments.last;
        if (name.startsWith(prefix) && name.endsWith('.ttf')) {
          loader.addFont(rootBundle.load('assets/fonts/$name'));
        }
      }
      await loader.load();
    }
    store = await LocalStore.inMemory();
  });

  Future<FakeApi> open(
    WidgetTester tester, {
    String language = 'ru',
    bool signedIn = true,
  }) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    FlutterSecureStorage.setMockInitialValues(
      signedIn ? {'lq.access_token': 't', 'lq.refresh_token': 'r'} : {},
    );
    await store.setOnboardingSeen(true);
    await store.setLocale(language);
    final api = FakeApi.demo();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          localStoreProvider.overrideWithValue(store),
          realtimeEventsProvider.overrideWith((_) => const Stream.empty()),
          dioClientProvider.overrideWith((ref) {
            ref.watch(sessionProvider);
            return DioClient(
              secureStorage: ref.watch(secureStorageProvider),
              dio: Dio()..httpClientAdapter = api,
              refreshDio: Dio()..httpClientAdapter = api,
            );
          }),
        ],
        child: const LifeQuestApp(),
      ),
    );
    await tester.pumpAndSettle();
    return api;
  }

  BuildContext screen(WidgetTester tester) =>
      tester.element(find.byType(Scaffold).last);

  for (final language in ['en', 'ru', 'uk', 'pt']) {
    testWidgets('every screen fits a small phone ($language)', (tester) async {
      await open(tester, language: language);
      final l10n = AppLocalizations.of(screen(tester));
      expect(find.byType(QuestCard), findsWidgets);

      for (final tab in [
        AppRoute.skills,
        AppRoute.bosses,
        AppRoute.social,
        AppRoute.profile,
        AppRoute.quests,
      ]) {
        screen(tester).goNamed(tab.name);
        await tester.pumpAndSettle();
        expect(find.text(l10n.loadingError), findsNothing, reason: tab.name);
      }
      for (final route in [
        AppRoute.stats,
        AppRoute.achievements,
        AppRoute.battlePass,
        AppRoute.shop,
        AppRoute.inventory,
        AppRoute.streaks,
        AppRoute.aiCoach,
        AppRoute.guild,
        AppRoute.guilds,
        AppRoute.pvp,
        AppRoute.settings,
        AppRoute.paywall,
      ]) {
        final context = screen(tester);
        context.pushNamed(route.name);
        await tester.pumpAndSettle();
        expect(find.text(l10n.loadingError), findsNothing, reason: route.name);
        for (final scrollable in find.byType(ListView).evaluate().toList()) {
          final list = find.byWidget(scrollable.widget);
          if ((scrollable.widget as ListView).scrollDirection ==
              Axis.vertical) {
            await tester.drag(
              list,
              const Offset(0, -3000),
              warnIfMissed: false,
            );
            await tester.pumpAndSettle();
          }
          break;
        }
        GoRouter.of(context).pop();
        await tester.pumpAndSettle();
      }
    });
  }

  testWidgets('signs in, completes a quest and shows the reward', (
    tester,
  ) async {
    final api = await open(tester, signedIn: false);
    final l10n = AppLocalizations.of(screen(tester));
    await tester.enterText(find.byType(TextFormField).first, 'a@b.co');
    await tester.enterText(find.byType(TextFormField).last, 'password');
    await tester.tap(find.text(l10n.signIn));
    await tester.pumpAndSettle();
    expect(find.byType(QuestCard), findsWidgets);

    final button = find.byTooltip(l10n.completeQuest).first;
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    await tester.pumpAndSettle();
    expect(
      api.requests.where((r) => r.path.endsWith('/complete')),
      hasLength(1),
    );
    expect(find.text(l10n.levelUp(8)), findsOneWidget);
    expect(find.text(l10n.bossDefeated), findsOneWidget);
  });

  testWidgets('puts a quest back when the server refuses it', (tester) async {
    final api = await open(tester);
    final l10n = AppLocalizations.of(screen(tester));
    final demo = api.respond;
    api.respond = (r) => r.path.endsWith('/complete')
        ? (409, fixture('error-conflict'))
        : demo(r);
    final button = find.byTooltip(l10n.completeQuest).first;
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    await tester.pumpAndSettle();
    expect(find.text(l10n.errorQuestDone), findsOneWidget);
  });

  testWidgets('forms open and fit', (tester) async {
    await open(tester);
    final l10n = AppLocalizations.of(screen(tester));
    await tester.tap(find.text(l10n.newQuest));
    await tester.pumpAndSettle();
    expect(find.text(l10n.createQuest), findsOneWidget);
    await tester.tapAt(const Offset(180, 20)); // outside the sheet
    await tester.pumpAndSettle();

    screen(tester).goNamed(AppRoute.bosses.name);
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10n.summonBoss));
    await tester.pumpAndSettle();
    expect(find.text(l10n.bossSize), findsOneWidget);
  });

  test('server errors are explained in the user language', () {
    final ru = lookupAppLocalizations(const Locale('ru'));
    String text(String message, int? status) =>
        ru.errorText(ApiException(message: message, statusCode: status));
    expect(text('Not enough gold', 400), ru.errorNotEnoughGold);
    expect(text('whatever', 500), ru.errorServer);
    expect(text('unknown rule', 400), ru.errorRejected);
    expect(text(ApiException.offline, null), ru.errorOffline);
    expect(ru.errorText(StateError('x')), ru.errorGeneric);
  });
}
