-- AlterEnum
ALTER TYPE "DeliveryPreferenceOrigin" ADD VALUE 'userChoice';

-- AlterTable
ALTER TABLE "user_delivery_bulk_changes" ADD COLUMN "skippedUserChoice" INTEGER NOT NULL DEFAULT 0;
