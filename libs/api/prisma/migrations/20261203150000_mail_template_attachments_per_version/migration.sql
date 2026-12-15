-- Attachments move from the template onto its versions: the email carries
-- its own, the letter prints its own. Every version keeps what it carries
-- today.

-- AlterTable
ALTER TABLE "mail_templates.variants" ADD COLUMN "ownAttachments" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "mail_template_attachments" DROP CONSTRAINT "mail_template_attachments_pkey";
ALTER TABLE "mail_template_attachments" ADD COLUMN "variantId" TEXT;

-- The template's documents go to the email and to every letter that does not
-- simply follow the email: one with its own text (also a letter without an
-- email beside it), and one that says what the email says but prints a pdf
-- of its own after it.
INSERT INTO "mail_template_attachments" ("mailTemplateId", "variantId", "documentId", "position")
SELECT a."mailTemplateId", v."id", a."documentId", a."position"
FROM "mail_template_attachments" a
JOIN "mail_templates.variants" v ON v."templateId" = a."mailTemplateId"
WHERE a."variantId" IS NULL
  AND (v."channel" = 'mail' OR NOT v."sameAsMail" OR v."letterAppendixId" IS NOT NULL);

DELETE FROM "mail_template_attachments" WHERE "variantId" IS NULL;

-- A letter that says what the email says, with a pdf of its own, keeps its
-- own list; the others follow the email's.
UPDATE "mail_templates.variants"
SET "ownAttachments" = true
WHERE "sameAsMail" AND "letterAppendixId" IS NOT NULL;

-- The single pdf printed after a letter becomes the last document of the
-- letter's list, where it was printed all along.
INSERT INTO "mail_template_attachments" ("mailTemplateId", "variantId", "documentId", "position")
SELECT
  v."templateId",
  v."id",
  v."letterAppendixId",
  COALESCE(
    (SELECT MAX(a."position") + 1 FROM "mail_template_attachments" a WHERE a."variantId" = v."id"),
    0
  )
FROM "mail_templates.variants" v
WHERE v."letterAppendixId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "mail_template_attachments" a
    WHERE a."variantId" = v."id" AND a."documentId" = v."letterAppendixId"
  );

-- AlterTable
ALTER TABLE "mail_template_attachments" DROP COLUMN "mailTemplateId";
ALTER TABLE "mail_template_attachments" ALTER COLUMN "variantId" SET NOT NULL;
ALTER TABLE "mail_template_attachments" ADD CONSTRAINT "mail_template_attachments_pkey" PRIMARY KEY ("variantId", "documentId");

-- AddForeignKey
ALTER TABLE "mail_template_attachments" ADD CONSTRAINT "mail_template_attachments_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "mail_templates.variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
