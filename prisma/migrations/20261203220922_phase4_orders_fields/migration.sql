-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveryDistrict" TEXT,
ADD COLUMN     "tiktokLiveId" TEXT;

-- CreateIndex
CREATE INDEX "Order_customerPhone_idx" ON "Order"("customerPhone");

-- CreateIndex
CREATE INDEX "Order_tiktokLiveId_idx" ON "Order"("tiktokLiveId");

-- CreateIndex
CREATE INDEX "Order_number_idx" ON "Order"("number");
