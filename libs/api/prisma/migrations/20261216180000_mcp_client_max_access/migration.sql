-- CreateEnum
CREATE TYPE "McpAccess" AS ENUM ('read', 'write', 'dangerous');

-- AlterTable
ALTER TABLE "mcp.clients" ADD COLUMN     "maxAccess" "McpAccess" NOT NULL DEFAULT 'read';

