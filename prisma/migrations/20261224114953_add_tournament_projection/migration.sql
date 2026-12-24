-- CreateTable
CREATE TABLE "Projection" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Projektion',
    "deadline" TIMESTAMP(3) NOT NULL,
    "roundCount" INTEGER NOT NULL,
    "roundConfig" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Projection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectionSlot" (
    "id" TEXT NOT NULL,
    "projectionId" TEXT NOT NULL,
    "roundIndex" INTEGER NOT NULL,
    "slotIndex" INTEGER NOT NULL,
    "homeParticipantId" TEXT,
    "awayParticipantId" TEXT,
    "actualWinnerId" TEXT,
    "manualOverride" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ProjectionSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectionPick" (
    "id" TEXT NOT NULL,
    "projectionId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pickedParticipantId" TEXT NOT NULL,
    "pointsAwarded" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectionPick_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Projection_competitionId_key" ON "Projection"("competitionId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectionSlot_projectionId_roundIndex_slotIndex_key" ON "ProjectionSlot"("projectionId", "roundIndex", "slotIndex");

-- CreateIndex
CREATE INDEX "ProjectionPick_projectionId_userId_idx" ON "ProjectionPick"("projectionId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectionPick_slotId_userId_key" ON "ProjectionPick"("slotId", "userId");

-- AddForeignKey
ALTER TABLE "Projection" ADD CONSTRAINT "Projection_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectionSlot" ADD CONSTRAINT "ProjectionSlot_projectionId_fkey" FOREIGN KEY ("projectionId") REFERENCES "Projection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectionSlot" ADD CONSTRAINT "ProjectionSlot_homeParticipantId_fkey" FOREIGN KEY ("homeParticipantId") REFERENCES "Participant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectionSlot" ADD CONSTRAINT "ProjectionSlot_awayParticipantId_fkey" FOREIGN KEY ("awayParticipantId") REFERENCES "Participant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectionSlot" ADD CONSTRAINT "ProjectionSlot_actualWinnerId_fkey" FOREIGN KEY ("actualWinnerId") REFERENCES "Participant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectionPick" ADD CONSTRAINT "ProjectionPick_projectionId_fkey" FOREIGN KEY ("projectionId") REFERENCES "Projection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectionPick" ADD CONSTRAINT "ProjectionPick_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "ProjectionSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectionPick" ADD CONSTRAINT "ProjectionPick_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectionPick" ADD CONSTRAINT "ProjectionPick_pickedParticipantId_fkey" FOREIGN KEY ("pickedParticipantId") REFERENCES "Participant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
