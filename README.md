# Life Quest

Life Quest turns real life into an RPG. Habits become quests, big goals become
bosses, and consistency brings XP, gold and streaks. It has nothing to do with
Conway's Game of Life, despite the repository's name.

## See it in two minutes

Docker is all you need:

```bash
docker compose -f infra/docker-compose.demo.yml up --build
```

Open http://localhost:8080 and press **Try the demo**. You get a hero with a month of
history, a guild, duels and a shop. The script for a presentation is in
[docs/DEMO.md](docs/DEMO.md) (in Russian).

## What is inside

| Folder | Contents |
|---|---|
| `backend/` | API and worker: NestJS, TypeScript, Prisma, PostgreSQL, Redis, BullMQ, Socket.IO |
| `mobile/` | Client for Android, iOS and web: Flutter, Riverpod, go_router; EN, RU, UK, PT |
| `infra/` | Docker Compose, Nginx, Kubernetes |
| `docs/` | Documentation |

| Area | Features |
|---|---|
| Account | Email, Google and Apple sign-in, password reset, account deletion |
| Progress | Levels, gold, energy, 8 skills, achievements, streaks with freezes |
| Quests and bosses | Daily, weekly, monthly and one-off quests; big goals with HP |
| Rewards | Shop of your own real-life rewards, inventory, cosmetics |
| Social | Guilds with live chat, missions and leaderboard; seven-day duels |
| Premium | Seasonal Battle Pass, subscription by Stripe, App Store or Google Play |
| Coach | Advice from your own statistics; written by a language model with Premium |

Integrations stay off until their keys are set. In-app purchases, push and
provider sign-in still have to be tried with real accounts; the
[release checklist](docs/DEPLOYMENT.md#2-release-checklist) lists what is needed.

## Development

```bash
cd infra
cp ../backend/.env.example ../backend/.env
docker compose up --build
```

| What | Address |
|---|---|
| API | http://localhost:3000/api/v1 |
| Swagger | http://localhost:3000/docs |
| Through Nginx | http://localhost/api/v1 |

The client, in another terminal:

```bash
cd mobile
flutter pub get
dart run build_runner build
flutter run -d chrome --web-port 8080
```

On an Android emulator add `--dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1`.

Checks, the same as in CI:

```bash
cd backend && npm ci && npm run prisma:generate && npm run lint && npm run build && npm test
npm run test:e2e        # needs PostgreSQL and Redis
cd ../mobile && flutter analyze --no-fatal-infos && flutter test
```

## Documentation

| Document | About |
|---|---|
| [DEMO](docs/DEMO.md) | Running and presenting the demo |
| [API](docs/API.md) | REST and WebSocket contract |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | Release checklist, rollout, operations |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | System design |
| [DATABASE](docs/DATABASE.md), [ER_DIAGRAM](docs/ER_DIAGRAM.md) | Data model |
| [GAME_DESIGN](docs/GAME_DESIGN.md) | Rules and balance |
| [WIREFRAMES](docs/WIREFRAMES.md), [ROADMAP](docs/ROADMAP.md), [FOLDER_STRUCTURE](docs/FOLDER_STRUCTURE.md) | Original plans |
| [CLAUDE](CLAUDE.md) | Short overview for contributors (in Russian) |

## License

Proprietary — © Life Quest. All rights reserved.
