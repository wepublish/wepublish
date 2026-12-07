-- AlterTable
ALTER TABLE "events.places" DROP COLUMN "proInfirmisDetailUrl",
DROP COLUMN "proInfirmisPictograms",
ADD COLUMN     "gintoEntryId" TEXT;
