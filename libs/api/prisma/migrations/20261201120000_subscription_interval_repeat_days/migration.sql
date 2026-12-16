-- AlterTable
ALTER TABLE "subscriptions.intervals" ADD COLUMN     "mailRepeatDays" SMALLINT,
ADD COLUMN     "letterRepeatDays" SMALLINT;

-- Until now the message about a failed renewal went out every night; the email keeps doing so until an editor sets something else.
UPDATE "subscriptions.intervals" SET "mailRepeatDays" = 1 WHERE "event" = 'RENEWAL_FAILED';
