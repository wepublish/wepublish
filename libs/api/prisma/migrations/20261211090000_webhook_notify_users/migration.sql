-- AlterTable
ALTER TABLE "webhooks.endpoint_settings" ADD COLUMN     "notifyUserIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
