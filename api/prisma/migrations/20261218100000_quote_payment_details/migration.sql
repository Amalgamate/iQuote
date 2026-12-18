-- Payment details from the business settings copied onto each quote when it is drafted.
-- Editable per quote; null on quotes created before this column existed.
ALTER TABLE "Quote"
ADD COLUMN "paymentInstructions" TEXT;
