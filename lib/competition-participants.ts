import type { ParticipantType, Prisma } from "@prisma/client";

export const participantTypeLabels: Record<ParticipantType, string> = {
  PLAYER: "Spieler",
  TEAM: "Team",
  COUNTRY: "Land",
};

export function competitionParticipantWhere(competitionId: string): Prisma.ParticipantWhereInput {
  return {
    OR: [
      { competitionEntries: { some: { competitionId } } },
      { homeFixtures: { some: { competitionId } } },
      { awayFixtures: { some: { competitionId } } },
    ],
  };
}
