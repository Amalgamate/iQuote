-- Rename User.organisationId to activeOrganisationId
ALTER TABLE "User" RENAME COLUMN "organisationId" TO "activeOrganisationId";

-- Create OrganisationMembership table
CREATE TABLE "OrganisationMembership" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "organisationId" TEXT NOT NULL,
  "role" "TeamRole" NOT NULL DEFAULT 'MEMBER',
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrganisationMembership_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "OrganisationMembership"
  ADD CONSTRAINT "OrganisationMembership_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganisationMembership"
  ADD CONSTRAINT "OrganisationMembership_organisationId_fkey"
  FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "OrganisationMembership_userId_organisationId_key"
  ON "OrganisationMembership"("userId", "organisationId");

CREATE INDEX "OrganisationMembership_userId_role_idx"
  ON "OrganisationMembership"("userId", "role");

CREATE INDEX "OrganisationMembership_organisationId_role_idx"
  ON "OrganisationMembership"("organisationId", "role");

-- Backfill from existing User rows
INSERT INTO "OrganisationMembership" (id, "userId", "organisationId", role, "joinedAt")
SELECT gen_random_uuid()::text, u.id, u."activeOrganisationId", u."teamRole"::"TeamRole", NOW()
FROM "User" u WHERE u."activeOrganisationId" IS NOT NULL
ON CONFLICT ("userId", "organisationId") DO NOTHING;

-- Backfill organisation owners whose activeOrganisationId may be NULL
INSERT INTO "OrganisationMembership" (id, "userId", "organisationId", role, "joinedAt")
SELECT gen_random_uuid()::text, o."ownerId", o.id, 'OWNER'::"TeamRole", NOW()
FROM "Organisation" o
WHERE NOT EXISTS (
  SELECT 1 FROM "OrganisationMembership" m
  WHERE m."userId" = o."ownerId" AND m."organisationId" = o.id
)
ON CONFLICT ("userId", "organisationId") DO NOTHING;
