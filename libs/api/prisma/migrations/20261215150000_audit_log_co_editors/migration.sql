ALTER TABLE "audit_logs" ADD COLUMN "coEditors" TEXT[] DEFAULT ARRAY[]::TEXT[];
