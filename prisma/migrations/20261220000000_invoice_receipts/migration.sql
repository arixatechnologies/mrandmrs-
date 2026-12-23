CREATE TABLE "InvoiceReceipt" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "document" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "providerMessageId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "claimedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InvoiceReceipt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "InvoiceReceipt_providerMessageId_key" ON "InvoiceReceipt"("providerMessageId");
CREATE UNIQUE INDEX "InvoiceReceipt_businessId_transactionId_key" ON "InvoiceReceipt"("businessId", "transactionId");
CREATE INDEX "InvoiceReceipt_businessId_status_createdAt_idx" ON "InvoiceReceipt"("businessId", "status", "createdAt");
ALTER TABLE "InvoiceReceipt" ADD CONSTRAINT "InvoiceReceipt_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
