-- CreateTable
CREATE TABLE "Fasching" (
    "eventId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Fasching_pkey" PRIMARY KEY ("eventId")
);

-- AddForeignKey
ALTER TABLE "Fasching" ADD CONSTRAINT "Fasching_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
