ALTER TABLE "MarketplaceProfile"
  ADD COLUMN "rfqEmailOptIn" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "rfqWhatsAppOptIn" BOOLEAN NOT NULL DEFAULT false;
