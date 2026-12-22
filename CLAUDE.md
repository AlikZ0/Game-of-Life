# Life Quest: описание проекта

Life Quest — приложение, которое превращает реальную жизнь в RPG: привычки становятся квестами, большие цели — боссами, регулярность — опытом, золотом и сериями (streaks). К игре «Жизнь» Конвея проект отношения не имеет, несмотря на название репозитория.

## 1 Состав репозитория

| Папка | Что внутри |
|---|---|
| `backend/` | API на NestJS 10 + TypeScript, Prisma 5, отдельный процесс-воркер |
| `mobile/` | Клиент на Flutter (Riverpod, go_router, Dio, Freezed, Hive), языки EN/RU/UK/PT |
| `infra/` | Docker Compose, Nginx, Kubernetes (base + overlays `staging` / `prod`) |
| `docs/` | Архитектура, API, схема БД, геймдизайн, roadmap, деплой, wireframes |
| `.github/workflows/` | `ci.yml` (проверки), `deploy.yml` (сборка образа и выкладка) |

## 2 Как всё связано

```
Flutter ──REST /api/v1──► Nginx / Ingress ──► API (NestJS) ──► PostgreSQL
        ◄─Socket.IO /realtime (клиента в mobile пока нет)─┘  │
                                                             ├──► Redis: очередь BullMQ, pub/sub, блокировки cron
                                                             ▼
                                           Worker ──► выдача достижений ──pub/sub──► API ──► WebSocket

Внешние сервисы, все опциональные: Google/Apple OAuth, Stripe, App Store, Google Play, FCM, Anthropic/OpenAI
```

- **API** (`src/main.ts`): HTTP, WebSocket и cron-задачи.
- **Worker** (`src/worker.ts`): обрабатывает очередь `gamification`. Сейчас реально работает одна задача — `evaluate-achievements`; `recompute-leaderboard` — заглушка.

## 3 Модули бэкенда (`backend/src/modules`)

| Модуль | Ответственность |
|---|---|
| `auth` | Email/Google/Apple, JWT на 15 минут, refresh-токен на 30 дней с ротацией |
| `character` | Персонаж; `awardRewards()` — единая точка начисления XP и золота |
| `quests` | CRUD квестов и `complete()` — главный игровой цикл |
| `gamification` | Чистая математика: уровни, награды, множители; контракт очереди |
| `bosses` | Боссы: HP, урон от квестов, награда за победу |
| `skills`, `stats`, `streaks` | Навыки, статистика, серии дней |
| `achievements` | Каталог в коде и движок выдачи |
| `economy` | Магазин личных наград, инвентарь, журнал золота |
| `social` | Гильдии (чат, миссии, рейтинг), PvP-дуэли на 7 дней |
| `monetization` | Stripe, покупки Apple/Google, Battle Pass |
| `ai-coach` | Советы по правилам; для Premium — текст от LLM |
| `notifications` | FCM-токены, ежедневное напоминание |
| `realtime` | Socket.IO, мост событий из воркера |
| `health` | `/health`, `/health/ready` |

Папки модуля: `domain/` (правила, порты) → `application/` (сервисы, DTO) → `infrastructure/` (Prisma, внешние API) → `presentation/` (контроллеры). Полностью схема соблюдена только в `auth`, `character` и `quests`; остальные сервисы обращаются к Prisma напрямую.

Общее для всех запросов: глобальный `JwtAuthGuard` (открытые маршруты помечены `@Public()`), лимит запросов, `ValidationPipe` с запретом лишних полей, ответ в обёртке `{ data, meta }`, ошибки в виде `{ statusCode, error, message, timestamp, path }`.

## 4 Главный цикл: `POST /quests/:id/complete`

1. Обновить серию дней и получить множитель.
2. Посчитать награду: база × сложность × серия.
3. Создать `QuestCompletion`; уникальный индекс `(questId, periodKey)` не даёт выполнить квест дважды за период.
4. Начислить XP, золото, опыт навыка, списать энергию.
5. Нанести урон связанному боссу.
6. Отправить WebSocket-события, поставить в очередь проверку достижений.
7. Обновить рейтинг гильдии, Battle Pass, PvP и миссии.

Формулы: XP до следующего уровня = `floor(100 × level^1.5)`; множитель XP от 0.5 (TRIVIAL) до 2.5 (EPIC); бонус серии от 1.05 (3 дня) до 1.5 (100 дней).

## 5 Данные

Схема — `backend/prisma/schema.prisma`, миграции с ней совпадают (проверено). Основная цепочка: `User` 1–1 `Character` → `Skill`, `Quest`, `Boss`, `Streak`, `InventoryItem`, `ShopReward`, `GoldLedgerEntry`. `AuditLog` в схеме есть, но в коде не используется.

## 6 Команды

```bash
# Всё в Docker
cd infra && cp ../backend/.env.example ../backend/.env && docker compose up --build

# Бэкенд (из backend/)
npm ci && npm run prisma:generate
npm test              # unit, база не нужна
npm run test:e2e      # нужны PostgreSQL, Redis и применённые миграции
npm run lint          # внимание: запускается с --fix и меняет файлы
npm run build
npm run prisma:deploy # применить миграции
npm run seed          # справочник достижений и сезон; без него достижения не работают

# Мобильное приложение (из mobile/)
flutter create . --project-name life_quest --platforms=android,ios,web   # один раз
flutter pub get
dart run build_runner build --delete-conflicting-outputs
flutter run --dart-define=API_BASE_URL=http://localhost:3000/api/v1
```

Обязательные переменные: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (от 16 символов). Полный список — `backend/.env.example`.

## 7 Правила для разработки

- Золото и XP менять только через `CharacterService` и только атомарно, с записью в `GoldLedgerEntry`.
- Новый маршрут по умолчанию закрыт; `@Public()` ставить осознанно. По `:id` всегда проверять владельца или членство.
- `BigInt` (`totalXp`, `Guild.xp`) перед отдачей в JSON превращать в строку.
- Менять схему только миграцией `npx prisma migrate dev --name <имя>`; применённые миграции не править.
- При изменении DTO сразу обновлять модель в `mobile/` и `docs/API.md`.
- Файлы `*.freezed.dart` и `*.g.dart` генерируются, в git их нет.
