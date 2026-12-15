-- AlterTable
ALTER TABLE "gift-codes" ADD COLUMN     "purchaseMailSentAt" TIMESTAMPTZ(3);


-- Codes issued before this column existed were mailed when they were issued.
UPDATE "gift-codes" SET "purchaseMailSentAt" = "issuedAt" WHERE "issuedAt" IS NOT NULL;
