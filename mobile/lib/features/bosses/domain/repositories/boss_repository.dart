import '../../../../core/utils/result.dart';
import '../entities/boss.dart';

abstract interface class BossRepository {
  Future<Result<List<Boss>>> getBosses();
  Future<Result<Boss>> getBoss(String id);

  /// The reward follows from [maxHp] on the server.
  Future<Result<Boss>> createBoss({
    required String name,
    String? description,
    required int maxHp,
    DateTime? deadline,
  });
  Future<Result<void>> abandonBoss(String id);
}
