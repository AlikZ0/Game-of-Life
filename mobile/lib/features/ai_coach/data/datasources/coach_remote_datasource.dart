import 'package:dio/dio.dart';

import '../../../../core/network/api_endpoints.dart';
import '../models/coach_models.dart';

class CoachRemoteDataSource {
  const CoachRemoteDataSource(this._dio);
  final Dio _dio;

  Future<CoachAnalysisModel> analyze(String language) async {
    final res = await _dio.get<Map<String, dynamic>>(
      ApiEndpoints.coachAnalyze,
      options: Options(headers: {'Accept-Language': language}),
    );
    final data = res.data!;
    return CoachAnalysisModel.fromJson(data);
  }
}
