-- Idempotent E2EE key storage (safe if 20250611120000 already ran or failed on fresh DBs).

CREATE TABLE IF NOT EXISTS "channel_key_bundles" (
    "channel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "wrapped_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_key_bundles_pkey" PRIMARY KEY ("channel_id","user_id")
);

DO $$ BEGIN
  ALTER TABLE "channel_key_bundles"
    ADD CONSTRAINT "channel_key_bundles_channel_id_fkey"
    FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "channel_key_bundles"
    ADD CONSTRAINT "channel_key_bundles_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

UPDATE "channels" SET "e2e_enabled" = true WHERE "e2e_enabled" = false;
