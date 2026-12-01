-- AlterTable
ALTER TABLE "gift-codes.offers" ADD COLUMN     "issueBeforePayment" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "redeemBeforePayment" BOOLEAN NOT NULL DEFAULT false;

