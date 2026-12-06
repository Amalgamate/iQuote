-- Align the migration history with schema.prisma.
--
-- These objects already exist in every environment because the schema was
-- originally created with `prisma db push`, which does not record migrations.
-- `prisma migrate diff --from-migrations --to-schema-datamodel` reports them as
-- drift, so `migrate deploy` on a fresh database produced a schema that differed
-- from production. Every statement below is idempotent.

-- Customer: search by name within an org (declared in schema.prisma, never migrated).
CREATE INDEX IF NOT EXISTS "Customer_organisationId_archivedAt_name_idx"
  ON "Customer" ("organisationId", "archivedAt", "name");

-- Supplier: same case, added to schema.prisma but never captured in a migration.
CREATE INDEX IF NOT EXISTS "Supplier_organisationId_archivedAt_name_idx"
  ON "Supplier" ("organisationId", "archivedAt", "name");

-- OrganisationMembership.role: schema has no default; db push left the old one.
ALTER TABLE "OrganisationMembership" ALTER COLUMN "role" DROP DEFAULT;

-- PlatformPlanPrice.updatedAt: schema uses @updatedAt only; db push left a DB default.
ALTER TABLE "PlatformPlanPrice" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- 20261130000000_multi_org_membership renamed the column but not its foreign key,
-- so the constraint kept the old name. Prisma derives the name from the column,
-- which made the migration history disagree with schema.prisma.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_organisationId_fkey')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_activeOrganisationId_fkey') THEN
    ALTER TABLE "User" RENAME CONSTRAINT "User_organisationId_fkey" TO "User_activeOrganisationId_fkey";
  END IF;
END $$;

-- Partial unique indexes that `prisma db push` cannot express. They are declared
-- in earlier migrations but were missing wherever the baseline was stamped by
-- hand instead of executed. `IF NOT EXISTS` keeps this safe on databases that
-- already have them.
CREATE UNIQUE INDEX IF NOT EXISTS "BillingPayment_one_pending_per_org_key"
  ON "BillingPayment" ("organisationId")
  WHERE "status" = 'PENDING';

CREATE UNIQUE INDEX IF NOT EXISTS "InvoicePaymentAttempt_one_unresolved_per_invoice_key"
  ON "InvoicePaymentAttempt" ("invoiceId")
  WHERE "status" IN ('PENDING', 'UNKNOWN', 'REVIEW');
