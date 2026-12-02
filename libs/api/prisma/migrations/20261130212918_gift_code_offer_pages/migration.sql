-- AlterTable
ALTER TABLE "gift-codes.offers" ADD COLUMN     "failPageId" TEXT,
ADD COLUMN     "successPageId" TEXT;

-- AddForeignKey
ALTER TABLE "gift-codes.offers" ADD CONSTRAINT "gift-codes.offers_successPageId_fkey" FOREIGN KEY ("successPageId") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gift-codes.offers" ADD CONSTRAINT "gift-codes.offers_failPageId_fkey" FOREIGN KEY ("failPageId") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

