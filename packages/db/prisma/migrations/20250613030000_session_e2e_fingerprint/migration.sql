ALTER TABLE "sessions" ADD COLUMN "e2e_fingerprint" VARCHAR(64);

DELETE FROM "user_identity_keys" a
USING "user_identity_keys" b
WHERE a."user_id" = b."user_id"
  AND a."device_id" = b."device_id"
  AND a."id" <> b."id"
  AND a."created_at" < b."created_at";

CREATE UNIQUE INDEX "user_identity_keys_user_id_device_id_key"
  ON "user_identity_keys" ("user_id", "device_id");
