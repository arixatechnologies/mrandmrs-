ALTER TABLE "BusinessUser" ADD COLUMN "staffRecordId" INTEGER;
ALTER TABLE "BusinessUser" ADD COLUMN "loginEnabled" BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX "BusinessUser_businessId_staffRecordId_key" ON "BusinessUser"("businessId", "staffRecordId");
ALTER TABLE "AuthSession" ADD COLUMN "checkoutOnly" BOOLEAN NOT NULL DEFAULT false;
