import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:life_quest/core/network/dio_client.dart';
import 'package:life_quest/core/storage/secure_storage.dart';
import 'package:life_quest/core/utils/result.dart';
import 'package:life_quest/features/achievements/data/datasources/achievement_remote_datasource.dart';
import 'package:life_quest/features/ai_coach/data/datasources/coach_remote_datasource.dart';
import 'package:life_quest/features/auth/data/datasources/auth_remote_datasource.dart';
import 'package:life_quest/features/battle_pass/data/datasources/battle_pass_remote_datasource.dart';
import 'package:life_quest/features/bosses/data/datasources/boss_remote_datasource.dart';
import 'package:life_quest/features/character/data/datasources/character_remote_datasource.dart';
import 'package:life_quest/features/economy/data/datasources/economy_remote_datasource.dart';
import 'package:life_quest/features/quests/data/datasources/quest_remote_datasource.dart';
import 'package:life_quest/features/quests/domain/entities/quest.dart';
import 'package:life_quest/features/quests/domain/entities/quest_enums.dart';
import 'package:life_quest/features/skills/data/datasources/skill_remote_datasource.dart';
import 'package:life_quest/features/social/data/social_repository.dart';
import 'package:life_quest/features/stats/data/datasources/stats_remote_datasource.dart';
import 'package:life_quest/features/streaks/data/datasources/streak_remote_datasource.dart';
import 'package:life_quest/features/subscription/subscription_repository.dart';

import '../support/fake_api.dart';

/// Runs every data source against real API responses (see test/fixtures).
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Dio dio;
  late FakeApi api;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'lq.access_token': 't'});
    api = FakeApi.demo();
    dio = DioClient(
      secureStorage: SecureStorage(),
      dio: Dio()..httpClientAdapter = api,
    ).dio;
  });

  const id = 'c123456789012345678901234';

  T ok<T>(Result<T> r) =>
      r.fold(onSuccess: (v) => v, onFailure: (e) => throw e);

  test('auth', () async {
    final session = (await AuthRemoteDataSource(
      dio,
    ).login('a@b.c', 'pw')).toSession();
    expect(session.user.email, 'hero@demo.lifequest.app');
    expect(session.user.hasCharacter, isTrue);
    expect(session.accessToken, 'access-token');
  });

  test('character', () async {
    final hero = (await CharacterRemoteDataSource(dio).me()).toEntity();
    expect((hero.name, hero.level), ('Алекс', 7));
    expect(hero.xpForNextLevel, 1852); // floor(100 × 7^1.5)
    expect(hero.levelProgress, closeTo(hero.xp / hero.xpForNextLevel, 0.01));
  });

  test('quests', () async {
    final source = QuestRemoteDataSource(dio);
    final quests = [for (final q in await source.list()) q.toEntity()];
    expect(quests, isNotEmpty);
    expect(quests.any((q) => q.bossId != null), isTrue);
    expect(quests.every((q) => q.xpReward > 0), isTrue);

    final reward = (await source.complete(id)).toEntity();
    expect(reward.leveledUp, isTrue);
    expect(reward.newLevel, 8);
    expect(reward.bossDefeated, isTrue);
    expect(reward.streakMilestone, 30);
  });

  test('a quest draft sends every field', () {
    const draft = QuestDraft(
      title: ' Run ',
      cadence: QuestCadence.daily,
      difficulty: QuestDifficulty.hard,
      daysOfWeek: [5, 1],
    );
    expect(draft.toJson(), {
      'title': 'Run',
      'description': '',
      'cadence': 'DAILY',
      'difficulty': 'HARD',
      'skillKey': null,
      'bossId': null,
      'repeatRule': {
        'daysOfWeek': [1, 5],
      },
    });
  });

  test('bosses', () async {
    final source = BossRemoteDataSource(dio);
    final bosses = [for (final b in await source.list()) b.toEntity()];
    expect(bosses.where((b) => b.isActive), isNotEmpty);
    expect(bosses.where((b) => b.isDefeated), isNotEmpty);
    expect((await source.get(id)).toEntity().rewardGold, greaterThan(0));
  });

  test('skills', () async {
    final source = SkillRemoteDataSource(dio);
    final skills = [for (final s in await source.list()) s.toEntity()];
    expect(skills, hasLength(8));
    expect(skills.every((s) => s.xpForNextLevel > 0), isTrue);
    expect(await source.heatmap(), isNotEmpty);
    expect((await source.history('programming')).events, isNotEmpty);
  });

  test('streak', () async {
    final streak = (await StreakRemoteDataSource(dio).me()).toEntity();
    expect(streak.current, 29);
    expect(streak.nextMilestone, 30);
  });

  test('economy', () async {
    final source = EconomyRemoteDataSource(dio);
    expect(await source.shop(), isNotEmpty);
    expect(await source.redeem(id), greaterThan(0));
    final items = [for (final i in await source.inventory()) i.toEntity()];
    expect(items.where((i) => i.equipped), isNotEmpty);
    expect(items.where((i) => i.isUsable), isNotEmpty);
  });

  test('achievements', () async {
    final list = [
      for (final a in await AchievementRemoteDataSource(dio).list())
        a.toEntity(),
    ];
    expect(list.where((a) => a.isUnlocked), isNotEmpty);
    expect(list.where((a) => a.criteria?['threshold'] is num), isNotEmpty);
  });

  test('battle pass', () async {
    final pass = (await BattlePassRemoteDataSource(dio).current()).toEntity();
    expect(pass.isPremium, isTrue);
    expect(pass.seasonId, matches(r'^season_\d{4}_q[1-4]$'));
    expect(pass.canClaim(1), isFalse);
    expect(pass.canClaim(4), isTrue, reason: 'premium half is unclaimed');
    expect(pass.canClaim(pass.currentTier + 1), isFalse);
    expect(pass.tiers.first.freeReward!.amount, greaterThan(0));
  });

  test('guilds', () async {
    final repository = SocialRepository(dio);
    final guild = ok(await repository.myGuild())!;
    expect(guild.members, isNotEmpty);
    expect(guild.missions, isNotEmpty);
    expect(guild.isLeader, isTrue);
    expect(ok(await repository.topGuilds()), isNotEmpty);
    expect(ok(await repository.messages(guild.id)), isNotEmpty);
  });

  test('no guild is not an error', () async {
    api.respond = (_) => (200, '{"data":null,"meta":{}}');
    expect(ok(await SocialRepository(dio).myGuild()), isNull);
  });

  test('duels', () async {
    final duels = ok(await SocialRepository(dio).challenges());
    expect(duels.where((d) => d.isActive), hasLength(1));
    expect(duels.where((d) => d.isPending && !d.isChallenger), hasLength(1));
  });

  test('statistics', () async {
    final source = StatsRemoteDataSource(dio);
    expect((await source.dashboard()).toEntity().questsCompleted30d, 112);
    expect(await source.xpSeries(), isNotEmpty);
    expect(await source.lifeBalance(), isNotEmpty);
  });

  test('coach', () async {
    final advice = (await CoachRemoteDataSource(dio).analyze('ru')).toEntity();
    expect(api.requests.last.headers['Accept-Language'], 'ru');
    expect(advice.aiSummary, isNull);
    expect(advice.questsCompleted30d, 112);
    expect(advice.suggestedQuests.first.isNeglected, isTrue);
  });

  test('subscription', () async {
    final s = ok(await SubscriptionRepository(dio).get());
    expect(s.isPremium, isTrue);
    expect(s.canCancelHere, isFalse, reason: 'the demo has no provider');
  });
}
