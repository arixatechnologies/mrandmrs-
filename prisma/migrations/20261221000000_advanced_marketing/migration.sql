CREATE TABLE "MarketingSettings" (
 "businessId" TEXT NOT NULL PRIMARY KEY, "revision" INTEGER NOT NULL DEFAULT 1,
 "config" JSONB NOT NULL, "enabledAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MarketingSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "MarketingEvent" (
 "id" TEXT NOT NULL PRIMARY KEY, "businessId" TEXT NOT NULL, "sourceKey" TEXT NOT NULL,
 "discountId" INTEGER NOT NULL, "payload" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "MarketingEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MarketingEvent_businessId_sourceKey_key" ON "MarketingEvent"("businessId","sourceKey");
CREATE TABLE "MarketingDelivery" (
 "id" TEXT NOT NULL PRIMARY KEY, "businessId" TEXT NOT NULL, "dedupeKey" TEXT NOT NULL,
 "clientId" INTEGER NOT NULL, "phone" TEXT NOT NULL, "kind" TEXT NOT NULL, "ruleId" TEXT, "eventId" TEXT,
 "payload" JSONB NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING', "error" TEXT,
 "attempts" INTEGER NOT NULL DEFAULT 0, "providerMessageId" TEXT, "claimedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MarketingDelivery_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MarketingDelivery_businessId_dedupeKey_key" ON "MarketingDelivery"("businessId","dedupeKey");
CREATE UNIQUE INDEX "MarketingDelivery_providerMessageId_key" ON "MarketingDelivery"("providerMessageId");
CREATE INDEX "MarketingDelivery_businessId_status_createdAt_idx" ON "MarketingDelivery"("businessId","status","createdAt");
CREATE INDEX "MarketingDelivery_businessId_phone_claimedAt_idx" ON "MarketingDelivery"("businessId","phone","claimedAt");
CREATE TABLE "MarketingSuppression" (
 "id" TEXT NOT NULL PRIMARY KEY, "businessId" TEXT NOT NULL, "phone" TEXT NOT NULL,
 "reason" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "MarketingSuppression_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MarketingSuppression_businessId_phone_key" ON "MarketingSuppression"("businessId","phone");
