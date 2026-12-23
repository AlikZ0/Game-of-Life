import 'package:dio/dio.dart';

import '../../../../core/network/api_endpoints.dart';
import '../models/boss_model.dart';

class BossRemoteDataSource {
  const BossRemoteDataSource(this._dio);
  final Dio _dio;

  Future<List<BossModel>> list() async {
    final res = await _dio.get<List<dynamic>>(ApiEndpoints.bosses);
    final items = res.data!;
    return items
        .map((e) => BossModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<BossModel> get(String id) async {
    final res = await _dio.get<Map<String, dynamic>>(ApiEndpoints.boss(id));
    return BossModel.fromJson(res.data!);
  }

  Future<BossModel> create(Map<String, dynamic> body) async {
    final res = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.bosses,
      data: body,
    );
    return BossModel.fromJson(res.data!);
  }

  Future<void> abandon(String id) =>
      _dio.post<void>(ApiEndpoints.abandonBoss(id));
}
