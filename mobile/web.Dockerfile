# ============================================================================
#  Life Quest — Flutter web client served by Nginx, used by the demo stack
#  (infra/docker-compose.demo.yml). The first build downloads the Flutter SDK
#  and takes several minutes; later builds reuse it.
# ============================================================================
FROM buildpack-deps:bookworm AS build

# Keep in step with .github/workflows/ci.yml.
ARG FLUTTER_VERSION=3.50.4
RUN git clone --quiet --depth 1 --branch "$FLUTTER_VERSION" \
    https://github.com/flutter/flutter.git /opt/flutter
ENV PATH="/opt/flutter/bin:$PATH" CI=true
RUN git config --global --add safe.directory /opt/flutter \
    && flutter config --no-analytics >/dev/null \
    && flutter precache --web

WORKDIR /app
COPY pubspec.yaml pubspec.lock l10n.yaml ./
RUN flutter pub get

COPY . .
ARG DEMO_MODE=false
ARG DEMO_EMAIL=
ARG DEMO_PASSWORD=
# Everything comes from our own origin: no fonts or engine files from a CDN.
RUN dart run build_runner build --delete-conflicting-outputs \
    && flutter build web --release --no-web-resources-cdn \
        --dart-define=API_BASE_URL=/api/v1 \
        --dart-define=DEMO_MODE="$DEMO_MODE" \
        --dart-define=DEMO_EMAIL="$DEMO_EMAIL" \
        --dart-define=DEMO_PASSWORD="$DEMO_PASSWORD"

FROM nginx:1.27-alpine
COPY --from=build /app/build/web /usr/share/nginx/html
