# Life Quest: описание проекта

Life Quest — приложение, которое превращает реальную жизнь в RPG: привычки становятся квестами, большие цели — боссами, регулярность — опытом, золотом и сериями (streaks). К игре «Жизнь» Конвея проект отношения не имеет, несмотря на название репозитория.

## 1 Состав репозитория

| Папка | Что внутри |
|---|---|
| `backend/` | API на NestJS 11 + TypeScript, Prisma 5, отдельный процесс-воркер |
| `mobile/` | Клиент на Flutter для Android, iOS и web (Riverpod, go_router, Dio, Freezed, Hive), языки EN/RU/UK/PT |
| `infra/` | Docker Compose (разработка и демо), Nginx, Kubernetes (base + overlays `staging` / `prod`) |
| `docs/` | `API`, `DEPLOYMENT`, `DEMO` и раздел 0 в `GAME_DESIGN` описывают текущее состояние; остальное — исходный замысел |
| `.github/workflows/` | `ci.yml` (проверки), `deploy.yml` (сборка образа и выкладка) |

## 2 Как всё связано

```
Flutter ──REST /api/v1──► Nginx / Ingress ──► API (NestJS) ──► PostgreSQL
        ◄──────────── Socket.IO /realtime ───────────┘        │
                                                             ├──► Redis: очередь BullMQ, pub/sub, блокировки cron
                                                             ▼
                                           Worker ──► выдача достижений ──pub/sub──► API ──► WebSocket

Внешние сервисы, все опциональные: Google/Apple OAuth, SMTP, Stripe, App Store, Google Play, FCM, Anthropic/OpenAI
```

- **API** (`src/main.ts`): HTTP, WebSocket и cron-задачи.
- **Worker** (`src/worker.ts`): обрабатывает очередь `gamification` — проверку достижений; отвечает на `/health` на порту `WORKER_PORT`.

## 3 Модули бэкенда (`backend/src/modules`)

| Модуль | Ответственность |
|---|---|
| `auth` | Email/Google/Apple, JWT на 15 минут, refresh-токен на 30 дней с ротацией, сброс пароля по коду, удаление аккаунта |
| `character` | Персонаж; `awardRewards()` — единая точка начисления XP и золота |
| `quests` | CRUD квестов и `complete()` — главный игровой цикл |
| `progression` | Всё, что следует за выполнением: гильдия, дуэли, сезон, достижения (таблица `OutboxEvent`, с повтором при сбое) |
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

В одной транзакции, под блокировкой персонажа:

1. Проверить, что квест активен и запланирован на сегодня (день — по часовому поясу персонажа).
2. Обновить серию дней и получить множитель.
3. Посчитать награду: база × сложность × серия; при нехватке энергии награда уменьшается.
4. Создать `QuestCompletion`; уникальный индекс `(questId, periodKey)` не даёт выполнить квест дважды за период.
5. Начислить XP, золото и опыт навыка, списать энергию, нанести урон боссу.
6. Записать `OutboxEvent`.

После неё: WebSocket-события, а затем обработка `OutboxEvent` — рейтинг и миссии гильдии, дуэли, Battle Pass, проверка достижений. Если шаг сорвался, его повторит ежеминутная задача.

Формулы и числа — раздел 0 в `docs/GAME_DESIGN.md`.

## 5 Данные

Схема — `backend/prisma/schema.prisma`. Основная цепочка: `User` 1–1 `Character` → `Skill`, `Quest`, `Boss`, `Streak`, `InventoryItem`, `ShopReward`, `GoldLedgerEntry`. Каталог достижений и текущий сезон создаются при старте API.

## 6 Команды

```bash
# Демо с готовыми данными: http://localhost:8080
docker compose -f infra/docker-compose.demo.yml up --build

# Разработка: API и базы в Docker
cd infra && cp ../backend/.env.example ../backend/.env && docker compose up --build

# Бэкенд (из backend/)
npm ci && npm run prisma:generate
npm test              # unit, база не нужна
npm run test:e2e      # нужны PostgreSQL, Redis и применённые миграции
npm run lint          # только проверка; исправления — npm run lint:fix
npm run build
npm run prisma:deploy # применить миграции

# Клиент (из mobile/)
flutter pub get
dart run build_runner build
flutter analyze --no-fatal-infos && flutter test
flutter run -d chrome --web-port 8080
```

Обязательные переменные: `DATABASE_URL`, `JWT_ACCESS_SECRET` (от 16 символов, в production от 32 случайных). Полный список — `backend/.env.example`; настройки клиента — `mobile/README.md`.

## 7 Правила для разработки

- Золото и XP менять только через `CharacterService` и только атомарно, с записью в `GoldLedgerEntry`.
- Новый маршрут по умолчанию закрыт; `@Public()` ставить осознанно. По `:id` всегда проверять владельца или членство.
- `BigInt` (`totalXp`, `Guild.xp`) перед отдачей в JSON превращать в строку.
- Менять схему только миграцией `npx prisma migrate dev --name <имя>`; применённые миграции не править.
- При изменении DTO сразу обновлять модель в `mobile/`, образец ответа в `mobile/test/fixtures/api` и `docs/API.md`.
- Тексты интерфейса — только через `mobile/lib/l10n/app_*.arb`, во всех четырёх языках; к пользователю обращаемся на «ты».
- Файлы `*.freezed.dart` и `*.g.dart` генерируются, в git их нет.
