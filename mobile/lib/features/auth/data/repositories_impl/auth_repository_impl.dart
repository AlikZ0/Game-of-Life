import '../../../../core/storage/secure_storage.dart';
import '../../../../core/utils/result.dart';
import '../../domain/entities/auth_session.dart';
import '../../domain/entities/auth_user.dart';
import '../../domain/repositories/auth_repository.dart';
import '../datasources/auth_remote_datasource.dart';

class AuthRepositoryImpl implements AuthRepository {
  const AuthRepositoryImpl({
    required AuthRemoteDataSource remote,
    required SecureStorage secureStorage,
  }) : _remote = remote,
       _secure = secureStorage;

  final AuthRemoteDataSource _remote;
  final SecureStorage _secure;

  Future<Result<AuthSession>> _authenticate(
    Future<AuthSession> Function() call,
  ) => guardResult(() async {
    final session = await call();
    await _secure.saveTokens(
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
    );
    return session;
  });

  @override
  Future<Result<AuthSession>> loginWithEmail({
    required String email,
    required String password,
  }) => _authenticate(
    () async => (await _remote.login(email, password)).toSession(),
  );

  @override
  Future<Result<AuthSession>> registerWithEmail({
    required String email,
    required String password,
  }) => _authenticate(
    () async => (await _remote.register(email, password)).toSession(),
  );

  @override
  Future<Result<AuthSession>> loginWithGoogle(String idToken) =>
      _authenticate(() async => (await _remote.google(idToken)).toSession());

  @override
  Future<Result<AuthSession>> loginWithApple(String idToken) =>
      _authenticate(() async => (await _remote.apple(idToken)).toSession());

  @override
  Future<Result<void>> requestPasswordReset(String email) =>
      guardResult(() => _remote.requestPasswordReset(email));

  @override
  Future<Result<void>> resetPassword({
    required String email,
    required String code,
    required String password,
  }) => guardResult(
    () => _remote.resetPassword(email: email, code: code, password: password),
  );

  @override
  Future<Result<void>> deleteAccount(String? password) => guardResult(() async {
    await _remote.deleteAccount(password);
    await _secure.clear();
  });

  @override
  Future<Result<AuthUser>> currentUser() =>
      guardResult(() async => (await _remote.me()).toEntity());

  @override
  Future<void> logout() async {
    final refreshToken = await _secure.readRefreshToken();
    // The device forgets the session at once, even if the server is away.
    await _secure.clear();
    if (refreshToken != null) {
      await guardResult(() => _remote.logout(refreshToken));
    }
  }
}
