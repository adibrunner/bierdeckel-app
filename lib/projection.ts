export interface ProjectionRound {
  roundIndex: number;
  name: string;
  points: number;
}

export interface ProjectionCoordinate {
  roundIndex: number;
  slotIndex: number;
}

export interface ProjectionPair {
  slotIndex: number;
  homeParticipantId: string | null;
  awayParticipantId: string | null;
}

export interface BracketSlot extends ProjectionPair, ProjectionCoordinate {
  id: string;
  actualWinnerId: string | null;
  manualOverride: boolean;
  resolvedAt: Date | null;
}

export type PicksByCoord = Record<string, string>;

export const defaultProjectionTitle = "Vorhersage";

export function projectionDisplayTitle(title: string) {
  return title === "Projektion" ? defaultProjectionTitle : title;
}

const roundNames = ["Finale", "Halbfinale", "Viertelfinale", "Achtelfinale", "Runde der 32", "Runde der 64"];

export function defaultRoundConfig(roundCount: number): ProjectionRound[] {
  return Array.from({ length: roundCount }, (_, roundIndex) => ({
    roundIndex,
    name: roundNames[roundCount - 1 - roundIndex],
    points: roundIndex === roundCount - 1 ? 2 ** roundIndex - 1 : 2 ** roundIndex,
  }));
}

export function slotCountForRound(roundCount: number, roundIndex: number) {
  return 2 ** (roundCount - 1 - roundIndex);
}

export function slotKey(roundIndex: number, slotIndex: number) {
  return `${roundIndex}:${slotIndex}`;
}

export function bracketCoordinates(roundCount: number): ProjectionCoordinate[] {
  return Array.from({ length: roundCount }, (_, roundIndex) =>
    Array.from({ length: slotCountForRound(roundCount, roundIndex) }, (_, slotIndex) => ({ roundIndex, slotIndex }))
  ).flat();
}

export function findMeetingSlot(round0Slots: ProjectionPair[], participantAId: string, participantBId: string): ProjectionCoordinate | null {
  if (participantAId === participantBId) return null;
  const indexOf = (id: string) => round0Slots.find((slot) =>
    slot.homeParticipantId === id || slot.awayParticipantId === id
  )?.slotIndex;
  let a = indexOf(participantAId);
  let b = indexOf(participantBId);
  if (a === undefined || b === undefined) return null;

  let roundIndex = 0;
  while (a !== b) {
    a = Math.floor(a / 2);
    b = Math.floor(b / 2);
    roundIndex++;
  }
  return { roundIndex, slotIndex: a };
}

export function getEntrantsForSlot(roundIndex: number, slotIndex: number, round0Slots: ProjectionPair[], winnerByCoord: PicksByCoord): [string | null, string | null] {
  if (roundIndex === 0) {
    const pair = round0Slots.find((slot) => slot.slotIndex === slotIndex);
    return [pair?.homeParticipantId ?? null, pair?.awayParticipantId ?? null];
  }
  return [
    winnerByCoord[slotKey(roundIndex - 1, slotIndex * 2)] ?? null,
    winnerByCoord[slotKey(roundIndex - 1, slotIndex * 2 + 1)] ?? null,
  ];
}

export function cascadeClearDownstream(
  picksByCoord: PicksByCoord, roundCount: number, roundIndex: number, slotIndex: number, removedParticipantId: string | undefined,
): PicksByCoord {
  const picks = { ...picksByCoord };
  if (!removedParticipantId) return picks;
  for (let round = roundIndex + 1, index = Math.floor(slotIndex / 2); round < roundCount; round++, index = Math.floor(index / 2)) {
    const key = slotKey(round, index);
    if (picks[key] !== removedParticipantId) break;
    delete picks[key];
  }
  return picks;
}

export function pruneInvalidPicks(roundCount: number, round0Slots: ProjectionPair[], picksByCoord: PicksByCoord): PicksByCoord {
  const valid: PicksByCoord = {};
  for (const { roundIndex, slotIndex } of bracketCoordinates(roundCount)) {
    const key = slotKey(roundIndex, slotIndex);
    const picked = picksByCoord[key];
    if (picked && getEntrantsForSlot(roundIndex, slotIndex, round0Slots, valid).includes(picked)) valid[key] = picked;
  }
  return valid;
}

export function validatePicksTree(roundCount: number, round0Slots: ProjectionPair[], picksByCoord: PicksByCoord): boolean {
  return Object.keys(pruneInvalidPicks(roundCount, round0Slots, picksByCoord)).length === Object.keys(picksByCoord).length;
}

export function getEliminatedParticipantIds(roundCount: number, slots: BracketSlot[]): Set<string> {
  const round0 = slots.filter((slot) => slot.roundIndex === 0);
  const eliminated = new Set<string>();
  for (const slot of slots) {
    if (!slot.actualWinnerId || slot.roundIndex >= roundCount) continue;
    const size = 2 ** slot.roundIndex;
    const start = slot.slotIndex * size;
    for (const pair of round0) {
      if (pair.slotIndex < start || pair.slotIndex >= start + size) continue;
      for (const entrant of [pair.homeParticipantId, pair.awayParticipantId]) {
        if (entrant && entrant !== slot.actualWinnerId) eliminated.add(entrant);
      }
    }
  }
  return eliminated;
}

export function scoreProjectionPick(pickedId: string, winnerId: string | null, points: number): number | null {
  return winnerId === null ? null : pickedId === winnerId ? points : 0;
}
