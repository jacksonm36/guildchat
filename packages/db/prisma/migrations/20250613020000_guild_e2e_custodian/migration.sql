ALTER TABLE "guilds"
  ADD COLUMN "e2e_custodian_public_key" TEXT,
  ADD COLUMN "e2e_custodian_private_key" TEXT;

CREATE TABLE "channel_custodian_bundles" (
    "channel_id" UUID NOT NULL,
    "wrapped_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_custodian_bundles_pkey" PRIMARY KEY ("channel_id")
);

ALTER TABLE "channel_custodian_bundles" ADD CONSTRAINT "channel_custodian_bundles_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
