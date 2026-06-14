-- Per-device wrapped channel keys (one bundle per user device).
ALTER TABLE "channel_key_bundles" ADD COLUMN "device_id" VARCHAR(36);

UPDATE "channel_key_bundles" ckb
SET "device_id" = (
  SELECT uik."device_id"
  FROM "user_identity_keys" uik
  WHERE uik."user_id" = ckb."user_id"
    AND uik."revoked_at" IS NULL
  ORDER BY uik."created_at" DESC
  LIMIT 1
);

DELETE FROM "channel_key_bundles" WHERE "device_id" IS NULL;

ALTER TABLE "channel_key_bundles" ALTER COLUMN "device_id" SET NOT NULL;

ALTER TABLE "channel_key_bundles" DROP CONSTRAINT "channel_key_bundles_pkey";
ALTER TABLE "channel_key_bundles"
  ADD CONSTRAINT "channel_key_bundles_pkey"
  PRIMARY KEY ("channel_id", "user_id", "device_id");
