ALTER TABLE "sessions"
  ADD COLUMN "browser_name" VARCHAR(64),
  ADD COLUMN "os_name" VARCHAR(64),
  ADD COLUMN "country" VARCHAR(8),
  ADD COLUMN "last_active_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "sessions" SET "last_active_at" = "created_at" WHERE "last_active_at" IS NULL;
