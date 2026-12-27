-- AlterTable
ALTER TABLE "mcp.clients" ADD COLUMN     "enforcePrivacyMode" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "mcp.oauth_artifacts" ADD COLUMN     "privacyMode" BOOLEAN;

