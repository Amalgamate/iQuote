CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "company" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "source" TEXT,
    "notes" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ContactCategory" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#21845f',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContactCategory_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ContactCategoryMembership" (
    "contactId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContactCategoryMembership_pkey" PRIMARY KEY ("contactId", "categoryId")
);
CREATE TABLE "InboxConversation" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "externalKey" TEXT NOT NULL,
    "subject" TEXT,
    "contactId" TEXT,
    "quoteId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "assignedToId" TEXT,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InboxConversation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "InboxMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "externalId" TEXT,
    "direction" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "content" VARCHAR(4000) NOT NULL,
    "deliveryStatus" TEXT NOT NULL DEFAULT 'RECEIVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InboxMessage_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Customer" ADD COLUMN "contactId" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "contactId" TEXT;

CREATE UNIQUE INDEX "Customer_contactId_key" ON "Customer"("contactId");
CREATE UNIQUE INDEX "Supplier_contactId_key" ON "Supplier"("contactId");
CREATE INDEX "Contact_organisationId_archivedAt_name_idx" ON "Contact"("organisationId", "archivedAt", "name");
CREATE INDEX "Contact_organisationId_email_idx" ON "Contact"("organisationId", "email");
CREATE INDEX "Contact_organisationId_phone_idx" ON "Contact"("organisationId", "phone");
CREATE UNIQUE INDEX "ContactCategory_organisationId_name_key" ON "ContactCategory"("organisationId", "name");
CREATE INDEX "ContactCategory_organisationId_name_idx" ON "ContactCategory"("organisationId", "name");
CREATE INDEX "ContactCategoryMembership_categoryId_idx" ON "ContactCategoryMembership"("categoryId");
CREATE UNIQUE INDEX "InboxConversation_organisationId_channel_externalKey_key" ON "InboxConversation"("organisationId", "channel", "externalKey");
CREATE INDEX "InboxConversation_organisationId_status_lastMessageAt_idx" ON "InboxConversation"("organisationId", "status", "lastMessageAt");
CREATE INDEX "InboxConversation_organisationId_assignedToId_lastMessageAt_idx" ON "InboxConversation"("organisationId", "assignedToId", "lastMessageAt");
CREATE UNIQUE INDEX "InboxMessage_conversationId_externalId_key" ON "InboxMessage"("conversationId", "externalId");
CREATE INDEX "InboxMessage_conversationId_createdAt_idx" ON "InboxMessage"("conversationId", "createdAt");

ALTER TABLE "Contact" ADD CONSTRAINT "Contact_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContactCategory" ADD CONSTRAINT "ContactCategory_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContactCategoryMembership" ADD CONSTRAINT "ContactCategoryMembership_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContactCategoryMembership" ADD CONSTRAINT "ContactCategoryMembership_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ContactCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InboxConversation" ADD CONSTRAINT "InboxConversation_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InboxConversation" ADD CONSTRAINT "InboxConversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InboxMessage" ADD CONSTRAINT "InboxMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "InboxConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create one canonical contact per existing customer/supplier, preserving the original rows and links.
INSERT INTO "Contact" ("id", "organisationId", "name", "email", "phone", "createdAt", "updatedAt")
SELECT 'ct_c_' || md5(c."id"), c."organisationId", c."name", c."email", c."phone", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Customer" c;
UPDATE "Customer" c SET "contactId" = 'ct_c_' || md5(c."id");
INSERT INTO "Contact" ("id", "organisationId", "name", "company", "email", "phone", "source", "notes", "createdAt", "updatedAt")
SELECT 'ct_s_' || md5(s."id"), s."organisationId", COALESCE(NULLIF(s."contactName", ''), s."name"), s."name", s."email", s."phone", 'SUPPLIER_DIRECTORY', s."notes", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "Supplier" s;
UPDATE "Supplier" s SET "contactId" = 'ct_s_' || md5(s."id");

-- Seed default role categories for each workspace and assign linked records.
INSERT INTO "ContactCategory" ("id", "organisationId", "name", "color", "updatedAt")
SELECT 'cat_customer_' || md5(o."id"), o."id", 'Customer', '#21845f', CURRENT_TIMESTAMP FROM "Organisation" o;
INSERT INTO "ContactCategory" ("id", "organisationId", "name", "color", "updatedAt")
SELECT 'cat_supplier_' || md5(o."id"), o."id", 'Supplier', '#5478a8', CURRENT_TIMESTAMP FROM "Organisation" o;
INSERT INTO "ContactCategoryMembership" ("contactId", "categoryId")
SELECT c."contactId", 'cat_customer_' || md5(c."organisationId") FROM "Customer" c WHERE c."contactId" IS NOT NULL;
INSERT INTO "ContactCategoryMembership" ("contactId", "categoryId")
SELECT s."contactId", 'cat_supplier_' || md5(s."organisationId") FROM "Supplier" s WHERE s."contactId" IS NOT NULL;

