# Life Quest — API Reference

REST and WebSocket contract of the NestJS backend, as implemented. In development
the same routes can be tried in Swagger at `/docs`; in production Swagger is off
unless `SWAGGER_ENABLED=true`.

## 1. Conventions

- **Base path** `/api/v1`, JSON in and out, timestamps in ISO-8601 UTC.
- **Auth** `Authorization: Bearer <accessToken>`. Every route needs it unless marked *public*.
- **Character** All game routes also need a character (`POST /characters`); without one they answer `404`.
- **Ownership** `:id` always refers to something of the caller's. Someone else's object answers `404` or `403`; guild data is for members only.
- **Big numbers** `totalXp` and a guild's `xp` are strings.
- **Unknown fields** in a request body are rejected with `400`.

A successful response is wrapped, `204` has no body:

```json
{ "data": { }, "meta": { "timestamp": "2026-12-23T04:21:24.923Z" } }
```

An error is not wrapped. `message` is a string, or a list of strings for validation errors:

```json
{
  "statusCode": 409,
  "error": "Conflict",
  "message": "Quest already completed this period",
  "timestamp": "2026-12-23T04:21:25.160Z",
  "path": "/api/v1/quests/ckq1/complete"
}
```

| Code | Meaning |
|------|---------|
| 400 | Invalid input, or the action is not possible (not enough gold, out of stock) |
| 401 | Access token missing, expired or revoked |
| 403 | Signed in, but not allowed |
| 404 | Not found, or not yours |
| 409 | Conflict: already done, already exists, quest not due today |
| 429 | Too many requests |
| 503 | A dependency is down or an integration is not configured |

Paged lists take `?page=1&limit=20` (limit up to 100) and return
`{ "items": [], "meta": { "page", "limit", "total", "totalPages" } }` inside `data`.

## 2. Auth

| Method | Path | Body | Notes |
|--------|------|------|-------|
| POST | `/auth/register` | `email`, `password` (8–72) | public, 6/min |
| POST | `/auth/login` | `email`, `password` | public, 8/min |
| POST | `/auth/google` | `idToken` | public, 12/min |
| POST | `/auth/apple` | `idToken` | public, 12/min |
| POST | `/auth/refresh` | `refreshToken` | public, 20/min; the old token stops working |
| POST | `/auth/logout` | `refreshToken` | public, 20/min; revokes the token |
| POST | `/auth/password/forgot` | `email` | public, 5/min; always `202` |
| POST | `/auth/password/reset` | `email`, `code` (6 digits), `password` | public, 5/min; signs out every device |
| GET | `/auth/me` | | current user |
| DELETE | `/auth/me` | `password` for accounts that have one | `204`; deletes the account and its data |

Register, login, OAuth and refresh return the same session:

```json
{
  "accessToken": "…", "refreshToken": "…", "expiresIn": 900,
  "hasCharacter": true,
  "user": { "id": "ckx1", "email": "hero@example.com" }
}
```

The access token lives 15 minutes, the refresh token 30 days. The reset code is
mailed (needs `SMTP_URL`) and lives 15 minutes.

## 3. Character

| Method | Path | Body |
|--------|------|------|
| POST | `/characters` | `name` (2–24), `characterClass`, `avatarKey?`, `timezone?` (IANA) |
| GET | `/characters/me` | |
| PATCH | `/characters/me` | any of `name`, `avatarKey`, `activeTitle`, `timezone` |

Days, streaks and quest periods follow the character's time zone, which can be
changed once a day. A title has to be owned.

```json
{
  "id": "ckc1", "name": "Alex", "avatarKey": "default", "characterClass": "MAGE",
  "level": 7, "xp": 1827, "xpToNext": 1852, "levelProgress": 0.98, "totalXp": "6115",
  "gold": 2954, "hp": 146, "maxHp": 160, "energy": 115, "maxEnergy": 115,
  "activeTitle": "Pathfinder", "timezone": "UTC"
}
```

## 4. Quests

| Method | Path | Notes |
|--------|------|-------|
| GET | `/quests?cadence=DAILY` | active quests; `cadence` optional |
| POST | `/quests` | create |
| PATCH | `/quests/:id` | any of the fields below |
| DELETE | `/quests/:id` | `204`; archives, history stays |
| POST | `/quests/:id/complete` | once per period, otherwise `409` |

Body: `title` (2–120), `description?`, `cadence?` (`DAILY` `WEEKLY` `MONTHLY`
`ONE_OFF`), `difficulty?` (`TRIVIAL` `EASY` `MEDIUM` `HARD` `EPIC`), `skillKey?`,
`bossId?`, `repeatRule?` (`{ "daysOfWeek": [1, 3, 5] }`, 1 = Monday, daily quests
only). `null` clears an optional field. Rewards are computed by the server.

```json
{
  "id": "ckq1", "title": "Code for 45 minutes", "description": null,
  "cadence": "DAILY", "difficulty": "HARD", "status": "ACTIVE",
  "xpReward": 32, "goldReward": 15, "energyCost": 14, "damage": 16,
  "skillKey": "programming", "bossId": "ckb1", "repeatRule": null,
  "completedThisPeriod": false, "dueToday": true
}
```

Completion:

```json
{
  "questId": "ckq1", "xpAwarded": 42, "goldAwarded": 420,
  "levelsGained": 1, "newLevel": 8, "goldBalance": 3624,
  "skillKey": "programming", "streak": 30, "streakMilestone": 30,
  "bossDamage": 16, "bossDefeated": true, "fatigued": false
}
```

`fatigued` means there was too little energy, so the reward was reduced. A boss's
own reward comes on top of `xpAwarded` and `goldAwarded`.

## 5. Bosses

| Method | Path | Notes |
|--------|------|-------|
| GET | `/bosses` | |
| POST | `/bosses` | `name` (2–120), `description?`, `maxHp` (10–10000), `deadline?` |
| GET | `/bosses/:id` | |
| GET | `/bosses/:id/quests` | quests that damage it |
| POST | `/bosses/:id/abandon` | no reward; linked quests stay |

A boss loses HP only when a linked quest is completed. Reward: XP = `maxHp`, gold =
half of it. Status: `ACTIVE`, `DEFEATED`, `ABANDONED`.

## 6. Skills, streaks, stats, achievements

| Method | Path | Returns |
|--------|------|---------|
| GET | `/skills` | skills with `level`, `xp`, `xpToNext`, `progress`, `totalXp` |
| GET | `/skills/heatmap?days=N` | `[{ date, xp }]` |
| GET | `/skills/:key/history` | `{ skillKey, events }` |
| GET | `/streaks/me` | `current`, `longest`, `freezeCount`, `lastActiveDay` |
| POST | `/streaks/freezes` | buys a freeze for 40 gold; holds 3, Premium 5 |
| GET | `/stats/dashboard` | totals, streak, `skillBalance` |
| GET | `/stats/xp-series?days=N` | `[{ date, xp }]` |
| GET | `/stats/life-balance` | `[{ key, name, share, neglected }]` |
| GET | `/achievements` | the catalog with `unlocked`, `progress` (0–1), rewards |
| POST | `/achievements/evaluate` | checks the caller's achievements now |

`days` is 1–365.

## 7. Economy

| Method | Path | Notes |
|--------|------|-------|
| GET | `/shop` | the caller's own real-life rewards |
| POST | `/shop` | `title` (2–80), `description?`, `goldCost`, `stock?` |
| DELETE | `/shop/:id` | |
| POST | `/shop/:id/redeem` | returns `coupon` and `goldBalance` |
| GET | `/inventory` | titles, cosmetics, consumables, coupons |
| POST | `/inventory/:id/equip` | `equipped?` (default `true`) |
| POST | `/inventory/:id/use` | consumables and coupons |
| GET | `/economy/ledger?page=&limit=` | every gold change, newest first |

## 8. Guilds

| Method | Path | Notes |
|--------|------|-------|
| GET | `/guilds?search=&page=&limit=` | public guilds by XP |
| POST | `/guilds` | `name` (3–40), `tag` (2–5), `description?`, `isPublic?` |
| GET | `/guilds/me` | own guild with members and missions; `null` without one |
| GET | `/guilds/:id` | members see everything, others the public card |
| POST | `/guilds/join` | `inviteCode`; 10/min |
| POST | `/guilds/:id/join` | public guild, or `inviteCode`; 10/min |
| POST | `/guilds/:id/leave` | leadership passes on; an empty guild is deleted |
| GET | `/guilds/:id/leaderboard` | members by weekly XP |
| GET, POST | `/guilds/:id/messages` | chat; `body` (1–500), 30/min |
| GET | `/guilds/:id/missions` | |
| POST | `/guilds/:id/missions` | leader only: `title`, `targetValue`, `metric?` (`XP`, `QUESTS_COMPLETED`), `expiresAt?` (up to 30 days) |

A guild has up to 50 members and 3 active missions. The gold for a mission follows
from its target and is shared between the members.

## 9. PvP

| Method | Path | Notes |
|--------|------|-------|
| GET | `/pvp` | the caller's duels |
| POST | `/pvp` | `opponentId` (character id), `metric` (`XP`, `QUESTS_COMPLETED`) |
| POST | `/pvp/:id/accept` | starts the seven days |
| POST | `/pvp/:id/decline` | |
| GET | `/pvp/:id/standings` | |

An invitation waits three days. Up to 10 duels can be open at once.

## 10. Battle Pass and subscription

| Method | Path | Notes |
|--------|------|-------|
| GET | `/battle-pass/current` | season, 30 tiers, progress |
| POST | `/battle-pass/claim/:tier` | grants every reward of the tier the caller is entitled to |
| GET | `/subscription` | `tier`, `status`, `provider`, `currentPeriodEnd`, `cancelAtPeriodEnd` |
| POST | `/subscription/checkout` | Stripe Checkout, returns the page's address |
| POST | `/subscription/cancel` | stops renewal of a Stripe subscription |
| POST | `/subscription/iap` | `provider` (`APPLE_IAP`, `GOOGLE_PLAY`), `receipt` |
| POST | `/subscription/webhook` | public, Stripe signature required |

`receipt` is the base64 receipt for Apple and
`{"productId": "…", "purchaseToken": "…"}` as a string for Google. Seasons follow the
calendar quarters and replace each other automatically.

## 11. AI coach and notifications

| Method | Path | Notes |
|--------|------|-------|
| GET | `/ai-coach/analyze` | 10/min; summary, strengths, weak areas, suggested quests |
| POST | `/ai-coach/generate-quests` | only the suggested quests |
| POST | `/notifications/token` | `fcmToken`, `platform` (`ios`, `android`, `web`) |
| DELETE | `/notifications/token` | `fcmToken`; `204` |

With Premium and `AI_API_KEY`, `summary` is written by the model in the language of
`Accept-Language` and `aiGenerated` is `true`. Otherwise the client builds the text
from the numbers in the response.

## 12. WebSocket

Socket.IO, namespace `/realtime`, transport `websocket`:

```js
io('https://api.example.com/realtime', { auth: { token: accessToken } });
```

The server puts the socket into the rooms of its character and guild; there is
nothing to subscribe to. When the access token expires the server closes the
connection, and the client connects again with a new one.

| Event from the server | When |
|-----------------------|------|
| `level-up` | the character gained a level |
| `boss-defeated` | a boss fell |
| `achievement-unlocked` | an achievement was unlocked |
| `guild:message` | a chat message, same shape as in `GET /guilds/:id/messages` |
| `leaderboard:update` | weekly XP in the guild changed |

Chat messages are sent over REST. The client may send `presence:ping`.

## 13. Service routes and limits

| Path | Notes |
|------|-------|
| `GET /health` | the process is up |
| `GET /health/ready` | `503` while PostgreSQL or Redis is unreachable |
| `GET /metrics` | Prometheus |

These have no `/api/v1` prefix, and the ingress does not expose them.

By default a client may make 120 requests per minute (`THROTTLE_LIMIT`,
`THROTTLE_TTL`). Limits are shared by all API replicas through Redis.

See also [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md) and
[GAME_DESIGN.md](GAME_DESIGN.md).
