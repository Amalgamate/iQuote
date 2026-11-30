-- CreateTable
CREATE TABLE "PODelivery" (
    "id" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "dispatchedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "deliveryNotes" TEXT,
    "trackingRef" TEXT,
    "confirmedBy" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PODelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PODelivery_purchaseOrderId_idx" ON "PODelivery"("purchaseOrderId");

-- AddForeignKey
ALTER TABLE "PODelivery" ADD CONSTRAINT "PODelivery_purchaseOrderId_fkey"
FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
