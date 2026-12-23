-- AlterTable
ALTER TABLE "SpecialQuestion" ADD COLUMN "participantType" "ParticipantType";

-- CreateTable
CREATE TABLE "CompetitionParticipant" (
    "competitionId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,

    CONSTRAINT "CompetitionParticipant_pkey" PRIMARY KEY ("competitionId", "participantId")
);

-- CreateIndex
CREATE INDEX "CompetitionParticipant_participantId_idx" ON "CompetitionParticipant"("participantId");

-- AddForeignKey
ALTER TABLE "CompetitionParticipant" ADD CONSTRAINT "CompetitionParticipant_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitionParticipant" ADD CONSTRAINT "CompetitionParticipant_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
