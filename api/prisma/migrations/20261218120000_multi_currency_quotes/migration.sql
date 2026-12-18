-- Multi-currency quotes, Phase A.
--
-- A quote keeps its catalogue prices in the organisation's base currency (KES) until it is
-- converted. Conversion writes the converted prices onto the lines and freezes the rate,
-- margin and source on the quote so the printed document can always show how the figure
-- was reached ("1 ZAR = 7.12 KES, 18 Dec 2026") and the quote can later be re-converted
-- or reverted without compounding rounding.
--
-- ExchangeRate is an append-only log of manually entered rates: a new rate is a new row,
-- the latest wins, and old rows are never updated so history is never rewritten.
ALTER TABLE "Quote"
ADD COLUMN "baseCurrency" TEXT,
ADD COLUMN "exchangeRate" DECIMAL(18,6),
ADD COLUMN "exchangeRateAsOf" TIMESTAMP(3),
ADD COLUMN "exchangeRateSource" TEXT,
ADD COLUMN "fxMarginPercent" DECIMAL(5,2);

ALTER TABLE "QuoteLine" ADD COLUMN "fxSourceUnitPrice" DECIMAL(14,2);

ALTER TABLE "Customer"
ADD COLUMN "country" TEXT,
ADD COLUMN "preferredCurrency" TEXT;

CREATE TABLE "ExchangeRate" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "baseCurrency" TEXT NOT NULL,
    "quoteCurrency" TEXT NOT NULL,
    "rate" DECIMAL(18,6) NOT NULL,
    "asOf" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ExchangeRate_org_pair_asOf_idx"
ON "ExchangeRate"("organisationId","baseCurrency","quoteCurrency","asOf");

ALTER TABLE "ExchangeRate" ADD CONSTRAINT "ExchangeRate_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
