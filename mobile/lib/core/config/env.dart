import 'package:flutter/foundation.dart';

/// Compile-time environment configuration.
///
/// Values are injected via `--dart-define` at build/run time:
/// ```
/// flutter run --dart-define=API_BASE_URL=http://localhost:3000/api/v1
/// ```
/// Features whose keys are missing hide themselves instead of failing.
abstract final class Env {
  const Env._();

  static const String _apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:3000/api/v1',
  );

  /// Base URL of the Life Quest REST API. A path such as `/api/v1` means "the
  /// origin the web app is served from".
  static final String apiBaseUrl = _apiBaseUrl.startsWith('/')
      ? Uri.base.resolve(_apiBaseUrl).toString()
      : _apiBaseUrl;

  /// Socket.IO endpoint: same host as the API.
  static final String realtimeUrl = '${Uri.parse(apiBaseUrl).origin}/realtime';

  /// OAuth client id of the backend (`GOOGLE_CLIENT_ID` there).
  static const String googleServerClientId = String.fromEnvironment(
    'GOOGLE_SERVER_CLIENT_ID',
  );

  /// Sign in with Apple; needs the capability in the iOS project.
  static const bool appleSignIn = bool.fromEnvironment('APPLE_SIGN_IN');

  static const String privacyPolicyUrl = String.fromEnvironment(
    'PRIVACY_POLICY_URL',
  );
  static const String termsUrl = String.fromEnvironment('TERMS_URL');

  /// Price shown on the web before the payment page, e.g. `$6.99`.
  static const String webPremiumPrice = String.fromEnvironment(
    'WEB_PREMIUM_PRICE',
  );

  /// Subscription product ids, comma separated, in App Store Connect / Google Play Console.
  static const String iapProductIds = String.fromEnvironment('IAP_PRODUCT_IDS');

  // Push notifications, mobile only (Firebase project settings → your app).
  static const String firebaseApiKey = String.fromEnvironment(
    'FIREBASE_API_KEY',
  );
  static const String firebaseAppId = String.fromEnvironment('FIREBASE_APP_ID');
  static const String firebaseSenderId = String.fromEnvironment(
    'FIREBASE_SENDER_ID',
  );
  static const String firebaseProjectId = String.fromEnvironment(
    'FIREBASE_PROJECT_ID',
  );
  static bool get pushConfigured =>
      !kIsWeb && firebaseApiKey.isNotEmpty && firebaseAppId.isNotEmpty;

  /// Demo builds offer one-tap sign-in to the sample account.
  static const bool demoMode = bool.fromEnvironment('DEMO_MODE');
  static const String demoEmail = String.fromEnvironment('DEMO_EMAIL');
  static const String demoPassword = String.fromEnvironment('DEMO_PASSWORD');

  /// Logs request lines (never bodies or headers: they carry credentials).
  static const bool enableLogging = bool.fromEnvironment('ENABLE_LOGGING');

  static const Duration connectTimeout = Duration(seconds: 15);
  static const Duration receiveTimeout = Duration(seconds: 20);
}
