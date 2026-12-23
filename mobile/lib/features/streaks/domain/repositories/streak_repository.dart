import '../../../../core/utils/result.dart';
import '../entities/streak.dart';

abstract interface class StreakRepository {
  Future<Result<Streak>> getStreak();

  /// Spends [Streak.freezePrice] gold on one more freeze.
  Future<Result<void>> buyFreeze();
}
