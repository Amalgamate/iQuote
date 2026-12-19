-- Phone-verified "my requests" lookup for customers without an account.
CREATE TABLE "RequestLookup" (
    "phone" TEXT NOT NULL,
    "codeHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastSentAt" TIMESTAMP(3),
    "tokenHash" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RequestLookup_pkey" PRIMARY KEY ("phone")
);

CREATE UNIQUE INDEX "RequestLookup_tokenHash_key" ON "RequestLookup"("tokenHash");
