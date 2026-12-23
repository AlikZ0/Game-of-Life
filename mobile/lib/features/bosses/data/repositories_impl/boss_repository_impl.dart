import '../../../../core/utils/result.dart';
import '../../domain/entities/boss.dart';
import '../../domain/repositories/boss_repository.dart';
import '../datasources/boss_remote_datasource.dart';

class BossRepositoryImpl implements BossRepository {
  const BossRepositoryImpl(this._remote);
  final BossRemoteDataSource _remote;

  @override
  Future<Result<List<Boss>>> getBosses() => guardResult(() async {
    final models = await _remote.list();
    return models.map((m) => m.toEntity()).toList();
  });

  @override
  Future<Result<Boss>> getBoss(String id) =>
      guardResult(() async => (await _remote.get(id)).toEntity());

  @override
  Future<Result<Boss>> createBoss({
    required String name,
    String? description,
    required int maxHp,
    DateTime? deadline,
  }) => guardResult(() async {
    final model = await _remote.create({
      'name': name,
      if (description != null && description.isNotEmpty)
        'description': description,
      'maxHp': maxHp,
      if (deadline != null) 'deadline': deadline.toUtc().toIso8601String(),
    });
    return model.toEntity();
  });

  @override
  Future<Result<void>> abandonBoss(String id) =>
      guardResult(() => _remote.abandon(id));
}
