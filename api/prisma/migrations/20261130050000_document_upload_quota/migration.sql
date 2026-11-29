ALTER TABLE "Subscription"
    ADD COLUMN "documentUploadsUsed" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "documentUploadsMonth" TEXT;
