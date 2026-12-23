import 'package:dio/dio.dart';

import '../../../../core/network/api_endpoints.dart';
import '../models/character_model.dart';

class CharacterRemoteDataSource {
  const CharacterRemoteDataSource(this._dio);
  final Dio _dio;

  Future<CharacterModel> me() async {
    final res = await _dio.get<Map<String, dynamic>>(ApiEndpoints.characterMe);
    return CharacterModel.fromJson(res.data!);
  }

  Future<CharacterModel> create({
    required String name,
    required String characterClass,
    required String avatarKey,
    required String timezone,
  }) async {
    final res = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.createCharacter,
      data: {
        'name': name,
        'characterClass': characterClass,
        'avatarKey': avatarKey,
        'timezone': timezone,
      },
    );
    return CharacterModel.fromJson(res.data!);
  }

  Future<CharacterModel> update(Map<String, dynamic> changes) async {
    final res = await _dio.patch<Map<String, dynamic>>(
      ApiEndpoints.characterMe,
      data: changes,
    );
    return CharacterModel.fromJson(res.data!);
  }
}
