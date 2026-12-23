-- Additive only: preserve all sessions and their original absolute expiry.
ALTER TABLE "AuthSession" ADD COLUMN "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
