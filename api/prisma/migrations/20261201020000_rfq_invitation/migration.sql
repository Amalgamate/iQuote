ALTER TABLE "RFQInvitation" RENAME COLUMN "providerOrganisationId" TO "supplierOrgId";
ALTER TABLE "RFQInvitation" RENAME COLUMN "providerProfileId" TO "supplierProfileId";

ALTER TABLE "RFQInvitation"
  RENAME CONSTRAINT "RFQInvitation_providerOrganisationId_fkey" TO "RFQInvitation_supplierOrgId_fkey";
ALTER TABLE "RFQInvitation"
  RENAME CONSTRAINT "RFQInvitation_providerProfileId_fkey" TO "RFQInvitation_supplierProfileId_fkey";

ALTER INDEX "RFQInvitation_rfqId_providerOrganisationId_key"
  RENAME TO "RFQInvitation_rfqId_supplierOrgId_key";
ALTER INDEX "RFQInvitation_providerOrganisationId_status_idx"
  RENAME TO "RFQInvitation_supplierOrgId_status_idx";

ALTER TABLE "RFQInvitation"
  ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "RFQInvitation"
  ALTER COLUMN "status" TYPE TEXT
  USING (CASE WHEN "status"::text = 'EXPIRED' THEN 'WITHDRAWN' ELSE "status"::text END);
ALTER TABLE "RFQInvitation"
  ALTER COLUMN "status" SET DEFAULT 'PENDING';
DROP TYPE "InvitationStatus";

ALTER TABLE "RFQInvitation"
  ADD COLUMN "declineReason" TEXT,
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
