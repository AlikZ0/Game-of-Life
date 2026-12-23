-- ── Data clean-up required by the constraints added below ───────────────────
UPDATE "characters" SET "gold" = 0 WHERE "gold" < 0;
UPDATE "shop_rewards" SET "stock" = 0 WHERE "stock" < 0;

-- Keep a store/Stripe subscription id on the oldest row only.
UPDATE "subscriptions" s SET "external_id" = NULL
WHERE s."external_id" IS NOT NULL AND EXISTS (
    SELECT 1 FROM "subscriptions" o
    WHERE o."provider" = s."provider" AND o."external_id" = s."external_id"
      AND (o."created_at", o."id") < (s."created_at", s."id")
);

-- Emails are matched case-insensitively from now on.
UPDATE "users" u SET "email" = lower(u."email")
WHERE u."email" <> lower(u."email") AND NOT EXISTS (
    SELECT 1 FROM "users" o WHERE o."id" <> u."id" AND lower(o."email") = lower(u."email")
);

-- Rows that no longer point at a character cannot get a foreign key.
DELETE FROM "guild_messages" m WHERE NOT EXISTS (SELECT 1 FROM "characters" c WHERE c."id" = m."character_id");
DELETE FROM "pvp_challenges" p WHERE NOT EXISTS (SELECT 1 FROM "characters" c WHERE c."id" = p."challenger_id")
    OR NOT EXISTS (SELECT 1 FROM "characters" c WHERE c."id" = p."opponent_id");

-- AlterTable
ALTER TABLE "battle_pass_progress" ADD COLUMN     "claimed_premium_tiers" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "characters" ADD COLUMN     "energy_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "last_reminder_day" TEXT,
ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'UTC',
ADD COLUMN     "timezone_changed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "guilds" ADD COLUMN     "invite_code" TEXT;

-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN     "family_id" TEXT,
ADD COLUMN     "rotated_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "last_event_at" TIMESTAMP(3),
ADD COLUMN     "last_verified_at" TIMESTAMP(3),
ADD COLUMN     "receipt" TEXT;

-- CreateTable
CREATE TABLE "user_identities" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "provider" "AuthProvider" NOT NULL,
    "provider_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_codes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_identities_user_id_idx" ON "user_identities"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_identities_provider_provider_id_key" ON "user_identities"("provider", "provider_id");

-- CreateIndex
CREATE INDEX "password_reset_codes_user_id_created_at_idx" ON "password_reset_codes"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "outbox_events_processed_at_next_attempt_at_idx" ON "outbox_events"("processed_at", "next_attempt_at");

-- CreateIndex
CREATE INDEX "characters_timezone_idx" ON "characters"("timezone");

-- CreateIndex
CREATE INDEX "guild_messages_character_id_idx" ON "guild_messages"("character_id");

-- CreateIndex
CREATE UNIQUE INDEX "guilds_invite_code_key" ON "guilds"("invite_code");

-- CreateIndex
CREATE INDEX "pvp_challenges_status_end_at_idx" ON "pvp_challenges"("status", "end_at");

-- CreateIndex
CREATE INDEX "quests_boss_id_idx" ON "quests"("boss_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "subscriptions_current_period_end_idx" ON "subscriptions"("current_period_end");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_provider_external_id_key" ON "subscriptions"("provider", "external_id");

-- AddForeignKey
ALTER TABLE "user_identities" ADD CONSTRAINT "user_identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_codes" ADD CONSTRAINT "password_reset_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_messages" ADD CONSTRAINT "guild_messages_character_id_fkey" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pvp_challenges" ADD CONSTRAINT "pvp_challenges_challenger_id_fkey" FOREIGN KEY ("challenger_id") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pvp_challenges" ADD CONSTRAINT "pvp_challenges_opponent_id_fkey" FOREIGN KEY ("opponent_id") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Existing external sign-ins become identities ────────────────────────────
INSERT INTO "user_identities" ("id", "user_id", "provider", "provider_id")
SELECT gen_random_uuid()::text, "id", "provider", "provider_id" FROM "users"
WHERE "provider" <> 'EMAIL' AND "provider_id" IS NOT NULL;

-- ── Invariants enforced by the database ─────────────────────────────────────
ALTER TABLE "characters" ADD CONSTRAINT "characters_gold_non_negative" CHECK ("gold" >= 0);
ALTER TABLE "shop_rewards" ADD CONSTRAINT "shop_rewards_stock_non_negative" CHECK ("stock" IS NULL OR "stock" >= 0);
