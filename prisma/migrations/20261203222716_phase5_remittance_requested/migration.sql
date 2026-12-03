-- AlterTable
ALTER TABLE "DeliveryPayment" ADD COLUMN     "remittanceRequestedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "DeliveryPayment_remittanceRequestedAt_idx" ON "DeliveryPayment"("remittanceRequestedAt");
