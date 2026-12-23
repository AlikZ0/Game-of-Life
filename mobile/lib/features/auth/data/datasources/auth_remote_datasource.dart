import 'package:dio/dio.dart';

import '../../../../core/network/api_endpoints.dart';
import '../models/auth_response_model.dart';
import '../models/user_model.dart';

/// Talks to the auth endpoints. Auth calls set `skipAuth` so they don't attach
/// a (possibly stale) bearer token.
class AuthRemoteDataSource {
  const AuthRemoteDataSource(this._dio);
  final Dio _dio;

  static final _noAuth = Options(extra: const {'skipAuth': true});

  Future<AuthResponseModel> login(String email, String password) async {
    final res = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.login,
      data: {'email': email, 'password': password},
      options: _noAuth,
    );
    return AuthResponseModel.fromJson(res.data!);
  }

  Future<AuthResponseModel> register(String email, String password) async {
    final res = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.register,
      data: {'email': email, 'password': password},
      options: _noAuth,
    );
    return AuthResponseModel.fromJson(res.data!);
  }

  Future<AuthResponseModel> google(String idToken) async {
    final res = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.oauthGoogle,
      data: {'idToken': idToken},
      options: _noAuth,
    );
    return AuthResponseModel.fromJson(res.data!);
  }

  Future<AuthResponseModel> apple(String idToken) async {
    final res = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.oauthApple,
      data: {'idToken': idToken},
      options: _noAuth,
    );
    return AuthResponseModel.fromJson(res.data!);
  }

  Future<void> requestPasswordReset(String email) => _dio.post<void>(
    ApiEndpoints.forgotPassword,
    data: {'email': email},
    options: _noAuth,
  );

  Future<void> resetPassword({
    required String email,
    required String code,
    required String password,
  }) => _dio.post<void>(
    ApiEndpoints.resetPassword,
    data: {'email': email, 'code': code, 'password': password},
    options: _noAuth,
  );

  Future<UserModel> me() async {
    final res = await _dio.get<Map<String, dynamic>>(ApiEndpoints.me);
    return UserModel.fromJson(res.data!);
  }

  Future<void> logout(String refreshToken) => _dio.post<void>(
    ApiEndpoints.logout,
    data: {'refreshToken': refreshToken},
    options: _noAuth,
  );

  Future<void> deleteAccount(String? password) => _dio.delete<void>(
    ApiEndpoints.me,
    data: {if (password != null) 'password': password},
  );
}
