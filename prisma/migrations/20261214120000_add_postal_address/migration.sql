-- AlterTable
ALTER TABLE "Event" ADD COLUMN "addressRequired" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Registration" ADD COLUMN "address" TEXT;
