import type { Prisma, Projection } from "@prisma/client";
import {
  findMeetingSlot, getEliminatedParticipantIds, getEntrantsForSlot, scoreProjectionPick, slotKey,
  type BracketSlot, type PicksByCoord, type ProjectionRound,
} from "@/lib/projection";

export const projectionTransactionOptions = { isolationLevel: "Serializable", timeout: 30000 } as const;
export const slotOrder = [{ roundIndex: "asc" }, { slotIndex: "asc" }] satisfies Prisma.ProjectionSlotOrderByWithRelationInput[];

type ProjectionData = Projection & { slots: BracketSlot[] };

export async function rescoreProjectionSlots(
  tx: Prisma.TransactionClient, roundConfig: ProjectionRound[], slots: BracketSlot[],
) {
  if (!slots.length) return;
  const slotById = new Map(slots.map((slot) => [slot.id, slot]));
  const picks = await tx.projectionPick.findMany({
    where: { slotId: { in: slots.map((slot) => slot.id) } },
    select: { id: true, slotId: true, pickedParticipantId: true, pointsAwarded: true },
  });
  const updates = new Map<number | null, string[]>();
  for (const pick of picks) {
    const slot = slotById.get(pick.slotId)!;
    const points = scoreProjectionPick(pick.pickedParticipantId, slot.actualWinnerId, roundConfig[slot.roundIndex].points);
    if (points === pick.pointsAwarded) continue;
    const ids = updates.get(points) ?? [];
    ids.push(pick.id);
    updates.set(points, ids);
  }
  for (const [pointsAwarded, ids] of updates) {
    await tx.projectionPick.updateMany({ where: { id: { in: ids } }, data: { pointsAwarded } });
  }
}

export async function persistProjectionWinners(
  tx: Prisma.TransactionClient, projection: ProjectionData, nextSlots: BracketSlot[],
) {
  const changed = nextSlots.filter((slot, index) => {
    const previous = projection.slots[index];
    return slot.actualWinnerId !== previous.actualWinnerId ||
      slot.manualOverride !== previous.manualOverride ||
      slot.resolvedAt?.getTime() !== previous.resolvedAt?.getTime();
  });
  for (const { id, actualWinnerId, manualOverride, resolvedAt } of changed) {
    await tx.projectionSlot.update({ where: { id }, data: { actualWinnerId, manualOverride, resolvedAt } });
  }
  await rescoreProjectionSlots(tx, projection.roundConfig as unknown as ProjectionRound[], changed);
}

export function clearProjectionWinner<T extends BracketSlot>(slot: T): T {
  return { ...slot, actualWinnerId: null, manualOverride: false, resolvedAt: null };
}

export async function syncFixtureToProjection(tx: Prisma.TransactionClient, competitionId: string, force = false) {
  const projection = await tx.projection.findUnique({ where: { competitionId }, include: { slots: { orderBy: slotOrder } } });
  if (!projection) return false;

  const fixtures = await tx.fixture.findMany({
    where: { competitionId, status: "FINISHED" },
    select: { homeParticipantId: true, awayParticipantId: true, startsAt: true, result: true },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
  });
  const round0 = projection.slots.filter((slot) => slot.roundIndex === 0);
  const origin = new Map<string, number>();
  for (const slot of round0) {
    if (slot.homeParticipantId) origin.set(slot.homeParticipantId, slot.slotIndex);
    if (slot.awayParticipantId) origin.set(slot.awayParticipantId, slot.slotIndex);
  }
  const candidates = new Map<string, { top: string; bottom: string; winner: string; date: Date }[]>();
  for (const fixture of fixtures) {
    const { homeParticipantId, awayParticipantId, startsAt } = fixture;
    const result = fixture.result as { home?: number; away?: number } | null;
    if (typeof result?.home !== "number" || typeof result.away !== "number" || result.home === result.away) continue;
    const coordinate = findMeetingSlot(round0, homeParticipantId, awayParticipantId);
    if (!coordinate) continue;
    const key = slotKey(coordinate.roundIndex, coordinate.slotIndex);
    const homeIsTop = coordinate.roundIndex === 0
      ? round0[coordinate.slotIndex].homeParticipantId === homeParticipantId
      : origin.get(homeParticipantId)! < origin.get(awayParticipantId)!;
    const rows = candidates.get(key) ?? [];
    rows.push({
      top: homeIsTop ? homeParticipantId : awayParticipantId,
      bottom: homeIsTop ? awayParticipantId : homeParticipantId,
      winner: result.home > result.away ? homeParticipantId : awayParticipantId,
      date: startsAt,
    });
    candidates.set(key, rows);
  }

  const known: PicksByCoord = {};
  let eliminated = new Set<string>();
  const resolved: BracketSlot[] = [];
  const seeds = round0.map(clearProjectionWinner);
  for (const slot of projection.slots) {
    const key = slotKey(slot.roundIndex, slot.slotIndex);
    const [top, bottom] = getEntrantsForSlot(slot.roundIndex, slot.slotIndex, round0, known);
    const manual = slot.manualOverride && slot.actualWinnerId !== null && [top, bottom].includes(slot.actualWinnerId);
    const candidate = candidates.get(key)?.find((row) =>
      (!top || row.top === top) && (!bottom || row.bottom === bottom) &&
      !eliminated.has(row.top) && !eliminated.has(row.bottom)
    );
    const next = manual && (!force || !candidate) ? slot : candidate
      ? { ...slot, actualWinnerId: candidate.winner, manualOverride: false, resolvedAt: candidate.date }
      : clearProjectionWinner(slot);
    resolved.push(next);
    if (next.actualWinnerId) {
      known[key] = next.actualWinnerId;
      eliminated = getEliminatedParticipantIds(projection.roundCount, [...seeds, ...resolved]);
    }
  }
  await persistProjectionWinners(tx, projection, resolved);
  return true;
}
