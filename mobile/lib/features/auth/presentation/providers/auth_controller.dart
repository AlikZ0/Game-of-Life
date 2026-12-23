import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';

import '../../../../core/config/di.dart';
import '../../../../core/network/api_exception.dart';
import '../../domain/entities/auth_user.dart';
import 'auth_providers.dart';
import '../../../../core/config/env.dart';
import '../../../../core/push/push_service.dart';
import '../../../../core/utils/result.dart';
import '../../domain/entities/auth_session.dart';

/// Coarse auth lifecycle for router redirects + gating.
enum AuthStatus { unknown, unauthenticated, needsCharacter, authenticated }

@immutable
class AuthState {
  const AuthState({
    this.status = AuthStatus.unknown,
    this.user,
    this.isSubmitting = false,
    this.error,
  });

  final AuthStatus status;
  final AuthUser? user;
  final bool isSubmitting;
  final ApiException? error;

  AuthState copyWith({
    AuthStatus? status,
    AuthUser? user,
    bool? isSubmitting,
    ApiException? error,
    bool clearError = false,
  }) => AuthState(
    status: status ?? this.status,
    user: user ?? this.user,
    isSubmitting: isSubmitting ?? this.isSubmitting,
    error: clearError ? null : (error ?? this.error),
  );
}

/// Central auth controller. Handles bootstrap (silent session restore), all
/// sign-in paths, and logout. The router watches [status] to redirect.
class AuthController extends StateNotifier<AuthState> {
  AuthController(this._ref) : super(const AuthState()) {
    _bootstrap();
    // React to forced sign-out (refresh failure) from the Dio client.
    _ref.listen<int>(unauthorizedSignalProvider, (_, __) => _forceSignOut());
  }

  final Ref _ref;

  Future<void> _bootstrap() async {
    final hasSession = await _ref.read(secureStorageProvider).hasSession;
    if (!hasSession) {
      state = state.copyWith(status: AuthStatus.unauthenticated);
      return;
    }
    final result = await _ref.read(authRepositoryProvider).currentUser();
    if (!mounted) return;
    result.fold(
      onSuccess: (user) =>
          state = state.copyWith(status: _statusFor(user), user: user),
      onFailure: (error) {
        // Without a connection a known hero may go in: every screen can retry.
        final known = _ref.read(localStoreProvider).cachedCharacter != null;
        state = state.copyWith(
          status: error.statusCode == null && known
              ? AuthStatus.authenticated
              : AuthStatus.unauthenticated,
        );
      },
    );
  }

  AuthStatus _statusFor(AuthUser user) =>
      user.hasCharacter ? AuthStatus.authenticated : AuthStatus.needsCharacter;

  Future<bool> loginWithEmail(String email, String password) => _run(
    () => _ref.read(loginWithEmailProvider)(email: email, password: password),
  );

  Future<bool> register(String email, String password) => _run(
    () =>
        _ref.read(registerWithEmailProvider)(email: email, password: password),
  );

  Future<bool> loginWithGoogle() => _run(() async {
    final account = await GoogleSignIn(
      serverClientId: Env.googleServerClientId,
    ).signIn();
    if (account == null) return null; // cancelled
    final auth = await account.authentication;
    final idToken = auth.idToken;
    if (idToken == null) {
      throw const ApiException(message: 'Google did not return an id token.');
    }
    return _ref.read(loginWithGoogleProvider)(idToken);
  });

  Future<bool> loginWithApple() => _run(() async {
    final AuthorizationCredentialAppleID credential;
    try {
      credential = await SignInWithApple.getAppleIDCredential(
        scopes: const [AppleIDAuthorizationScopes.email],
      );
    } on SignInWithAppleAuthorizationException catch (e) {
      if (e.code == AuthorizationErrorCode.canceled) return null;
      rethrow;
    }
    final token = credential.identityToken;
    if (token == null) {
      throw const ApiException(
        message: 'Apple did not return an identity token.',
      );
    }
    return _ref.read(loginWithAppleProvider)(token);
  });

  /// Marks the account as having a character (called after creation flow).
  void markCharacterCreated() {
    final user = state.user;
    state = state.copyWith(
      status: AuthStatus.authenticated,
      user: user == null
          ? null
          : AuthUser(id: user.id, email: user.email, hasCharacter: true),
    );
  }

  Future<void> logout() async {
    await _ref.read(pushServiceProvider).detach();
    await _ref.read(logoutUseCaseProvider)();
    await _endSession();
  }

  /// Deletes the account and everything in it. Throws an [ApiException] if the
  /// server refuses, e.g. because of a wrong password.
  Future<void> deleteAccount(String? password) async {
    final result = await _ref
        .read(authRepositoryProvider)
        .deleteAccount(password);
    final error = result.errorOrNull;
    if (error != null) throw error;
    await _endSession();
  }

  void clearError() => state = state.copyWith(clearError: true);

  Future<void> _forceSignOut() async {
    await _ref.read(secureStorageProvider).clear();
    await _endSession();
  }

  Future<void> _endSession() async {
    await _ref.read(localStoreProvider).clearCache();
    state = const AuthState(status: AuthStatus.unauthenticated);
    _ref.read(sessionProvider.notifier).state++;
  }

  /// Shared runner for the various sign-in flows: toggles [isSubmitting],
  /// maps failures into [error], and returns whether auth succeeded. A null
  /// result means the user changed their mind.
  Future<bool> _run(Future<Result<AuthSession>?> Function() action) async {
    state = state.copyWith(isSubmitting: true, clearError: true);
    ApiException error;
    try {
      final result = await action();
      if (result == null) {
        state = state.copyWith(isSubmitting: false);
        return false;
      }
      final session = result.valueOrNull;
      if (session != null) {
        _ref.read(sessionProvider.notifier).state++;
        state = AuthState(status: _statusFor(session.user), user: session.user);
        return true;
      }
      error = result.errorOrNull!;
    } on ApiException catch (e) {
      error = e;
    } catch (e) {
      // Sign-in SDKs throw exceptions of their own.
      error = ApiException(message: e.toString());
    }
    state = state.copyWith(isSubmitting: false, error: error);
    return false;
  }
}

final authControllerProvider = StateNotifierProvider<AuthController, AuthState>(
  (ref) => AuthController(ref),
);
