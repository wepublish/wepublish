-- AlterTable
ALTER TABLE "gift-codes.offers" ADD COLUMN     "orderMailTemplateId" TEXT;

-- AddForeignKey
ALTER TABLE "gift-codes.offers" ADD CONSTRAINT "gift-codes.offers_orderMailTemplateId_fkey" FOREIGN KEY ("orderMailTemplateId") REFERENCES "mail_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

