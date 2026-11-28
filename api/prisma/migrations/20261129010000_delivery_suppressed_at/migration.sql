-- Record provider-suppressed emails so a message that was accepted but never
-- sent is not left showing as "Sent" forever.
ALTER TABLE "QuoteDelivery" ADD COLUMN "suppressedAt" TIMESTAMP(3);
ALTER TABLE "InvoiceDelivery" ADD COLUMN "suppressedAt" TIMESTAMP(3);
ALTER TABLE "ReceiptDelivery" ADD COLUMN "suppressedAt" TIMESTAMP(3);
