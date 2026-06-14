-- Account-bound E2EE identity (one keypair per user, private key encrypted at rest on server)
ALTER TABLE "users"
  ADD COLUMN "e2e_account_public_key" TEXT,
  ADD COLUMN "e2e_account_private_key" TEXT,
  ADD COLUMN "e2e_account_fingerprint" VARCHAR(64),
  ADD COLUMN "e2e_account_updated_at" TIMESTAMPTZ(6);
