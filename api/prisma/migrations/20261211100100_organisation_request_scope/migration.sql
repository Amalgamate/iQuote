-- Lets a business pin the industry scope that drives its public request form.
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "requestScope" TEXT;
