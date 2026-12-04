-- CreateEnum
CREATE TYPE "OrganizationMemberRole" AS ENUM ('owner', 'admin', 'member');

-- AlterTable
ALTER TABLE "events.organizations.members" ADD COLUMN     "role" "OrganizationMemberRole" NOT NULL DEFAULT 'member';
