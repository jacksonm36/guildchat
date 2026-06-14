-- Enable E2EE by default and add per-user wrapped channel keys.
UPDATE "channels" SET "e2e_enabled" = true WHERE "e2e_enabled" = false;

CREATE TABLE "channel_key_bundles" (
    "channel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "wrapped_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_key_bundles_pkey" PRIMARY KEY ("channel_id","user_id")
);

ALTER TABLE "channel_key_bundles" ADD CONSTRAINT "channel_key_bundles_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "channel_key_bundles" ADD CONSTRAINT "channel_key_bundles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
