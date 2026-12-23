# Life Quest — client

Flutter app for Android, iOS and web. State is Riverpod, navigation go_router, HTTP
Dio, models Freezed, local settings Hive, tokens in secure storage.

```
lib/
├── main.dart, app.dart     # start, theme, language, router
├── core/                   # config, network, realtime, push, storage, theme, widgets
├── l10n/                   # texts: EN, RU, UK, PT
└── features/<name>/        # data → domain → presentation
```

## Run

```bash
flutter pub get
dart run build_runner build      # *.freezed.dart and *.g.dart are not in git
flutter run -d chrome --web-port 8080
```

The backend allows web origins on ports 8080 and 3000 by default (`CORS_ORIGINS`).

## Settings

Everything is passed as `--dart-define=NAME=value` when building. A feature whose
settings are missing is hidden.

| Name | Purpose |
|---|---|
| `API_BASE_URL` | Backend address; default `http://localhost:3000/api/v1` |
| `GOOGLE_SERVER_CLIENT_ID` | Shows Google sign-in; the same value as `GOOGLE_CLIENT_ID` in the backend |
| `APPLE_SIGN_IN=true` | Shows Apple sign-in on Apple devices |
| `PRIVACY_POLICY_URL`, `TERMS_URL` | Links at registration and in settings |
| `WEB_PREMIUM_PRICE` | Price text on the web paywall |
| `IAP_PRODUCT_IDS` | Store subscriptions, comma separated |
| `FIREBASE_API_KEY`, `FIREBASE_APP_ID`, `FIREBASE_SENDER_ID`, `FIREBASE_PROJECT_ID` | Push |
| `DEMO_MODE`, `DEMO_EMAIL`, `DEMO_PASSWORD` | Demo button; never in a public build |
| `ENABLE_LOGGING=true` | Request log in development |

## Android and iOS

The application id is `app.lifequest` on both platforms. Change it before the first
upload if that name is not yours: `android/app/build.gradle.kts`, the package of
`MainActivity.kt`, and `PRODUCT_BUNDLE_IDENTIFIER` in Xcode.

**Android.** For a store build create `android/key.properties` (ignored by git):

```properties
storeFile=/absolute/path/upload.jks
storePassword=…
keyAlias=upload
keyPassword=…
```

```bash
flutter build appbundle --dart-define=API_BASE_URL=https://api.example.com/api/v1
```

**iOS.** Choose your team in Xcode and enable *Sign in with Apple*, *Push
Notifications* and *In-App Purchase* for the App ID. Google sign-in takes its iOS
client from `ios/Flutter/Google.xcconfig`. Then run `flutter build ipa`.

## Tests

```bash
flutter analyze --no-fatal-infos
flutter test
```

`test/fixtures/api` holds real responses of the backend. When a response changes,
update the fixture together with the model. `test/app_test.dart` opens every screen on
a small phone in all four languages.

Texts live in `lib/l10n/app_*.arb`; add a key to all four files.
