CREATE TABLE "LoyaltyStamp" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "customerId" INTEGER NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "serviceAmount" DECIMAL(12,2) NOT NULL,
    "issuedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoyaltyStamp_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoyaltyStamp_eligible_service_amount" CHECK ("serviceAmount" > 500)
);
CREATE UNIQUE INDEX "LoyaltyStamp_businessId_transactionId_key" ON "LoyaltyStamp"("businessId", "transactionId");
CREATE INDEX "LoyaltyStamp_businessId_customerId_createdAt_idx" ON "LoyaltyStamp"("businessId", "customerId", "createdAt");
ALTER TABLE "LoyaltyStamp" ADD CONSTRAINT "LoyaltyStamp_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Server session/tenant authorization only; do not expose client rewards via REST.
ALTER TABLE "LoyaltyStamp" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "LoyaltyStamp" FROM PUBLIC;
DO $$
DECLARE browser_role TEXT;
BEGIN
  FOREACH browser_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = browser_role) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE "LoyaltyStamp" FROM %I', browser_role);
    END IF;
  END LOOP;
END
$$;
