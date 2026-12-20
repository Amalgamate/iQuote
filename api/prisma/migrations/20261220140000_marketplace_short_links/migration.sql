CREATE TYPE "MarketplaceShortLinkKind" AS ENUM ('CATALOGUE', 'BOOKLIST_REQUEST');

CREATE TABLE "MarketplaceShortLink" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "kind" "MarketplaceShortLinkKind" NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketplaceShortLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MarketplaceShortLink_code_key" ON "MarketplaceShortLink"("code");
CREATE UNIQUE INDEX "MarketplaceShortLink_organisationId_kind_key" ON "MarketplaceShortLink"("organisationId", "kind");

ALTER TABLE "MarketplaceShortLink"
ADD CONSTRAINT "MarketplaceShortLink_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
