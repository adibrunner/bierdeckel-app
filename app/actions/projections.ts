"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  bracketCoordinates, getEntrantsForSlot, pruneInvalidPicks, scoreProjectionPick, slotCountForRound, slotKey,
  validatePicksTree, type PicksByCoord, type ProjectionRound,
} from "@/lib/projection";
import {
  clearProjectionWinner, persistProjectionWinners, projectionTransactionOptions, rescoreProjectionSlots,
  slotOrder, syncFixtureToProjection,
} from "@/lib/projection-store";

export type ProjectionActionState = { error?: string; success?: boolean; pruned?: number };

async function requireUser(admin = false) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Nicht angemeldet.");
  if (admin && session.user.role !== "ADMIN") throw new Error("Keine Berechtigung.");
  return session.user.id;
}

function refresh(competitionId: string) {
  revalidatePath(`/competitions/${competitionId}`);
  revalidatePath(`/competitions/${competitionId}/projection`);
}

function json(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string") return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

const idSchema = z.string().min(1).max(128);
const configSchema = z.object({
  competitionId: idSchema,
  title: z.string().trim().min(1).max(100),
  deadline: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  roundCount: z.coerce.number().int().min(3).max(6),
  roundConfig: z.array(z.object({
    roundIndex: z.int().min(0).max(5),
    name: z.string().trim().min(1).max(80),
    points: z.int().min(0).max(100000),
  })).min(3).max(6),
}).refine(({ roundCount, roundConfig }) =>
  roundConfig.length === roundCount && roundConfig.every((round, index) => round.roundIndex === index)
);

export async function upsertProjectionConfig(_prev: ProjectionActionState, formData: FormData): Promise<ProjectionActionState> {
  await requireUser(true);
  const parsed = configSchema.safeParse({
    ...Object.fromEntries(formData),
    roundConfig: json(formData.get("roundConfig")),
  });
  if (!parsed.success) return { error: "Bitte einen Titel, eine gültige Deadline und für jede Runde Name und Punkte angeben." };
  const { competitionId, ...settings } = parsed.data;

  const result = await prisma.$transaction(async (tx) => {
    const competition = await tx.competition.findUnique({ where: { id: competitionId }, select: { id: true } });
    if (!competition) return { error: "Wettbewerb nicht gefunden." };
    const previous = await tx.projection.findUnique({ where: { competitionId } });
    const now = new Date();
    if (previous && previous.deadline <= now && settings.deadline > now) {
      return { error: "Eine bereits geschlossene Vorhersage kann nicht wieder geöffnet werden." };
    }
    const projection = await tx.projection.upsert({
      where: { competitionId },
      create: { competitionId, ...settings },
      update: settings,
    });
    if (!previous || previous.roundCount !== settings.roundCount) {
      if (previous) await tx.projectionSlot.deleteMany({ where: { projectionId: projection.id } });
      await tx.projectionSlot.createMany({
        data: bracketCoordinates(settings.roundCount).map((coordinate) => ({ ...coordinate, projectionId: projection.id })),
      });
    } else {
      const slots = await tx.projectionSlot.findMany({ where: { projectionId: projection.id, actualWinnerId: { not: null } } });
      await rescoreProjectionSlots(tx, settings.roundConfig, slots);
    }
    return { success: true };
  }, projectionTransactionOptions);
  if (result.success) refresh(competitionId);
  return result;
}

const pairingsSchema = z.array(z.object({
  slotIndex: z.int().min(0).max(31),
  homeParticipantId: idSchema.nullable(),
  awayParticipantId: idSchema.nullable(),
})).min(4).max(32);

export async function saveProjectionTree(competitionId: string, input: unknown): Promise<ProjectionActionState> {
  await requireUser(true);
  const parsed = pairingsSchema.safeParse(input);
  if (!idSchema.safeParse(competitionId).success || !parsed.success) return { error: "Ungültige Paarungen." };
  const pairs = parsed.data;
  const entrants = pairs.flatMap(({ homeParticipantId, awayParticipantId }) =>
    [homeParticipantId, awayParticipantId].filter((id): id is string => id !== null)
  );
  if (new Set(entrants).size !== entrants.length) return { error: "Jeder Teilnehmende darf nur einmal im Turnierbaum vorkommen." };

  const result = await prisma.$transaction(async (tx) => {
    const projection = await tx.projection.findUnique({
      where: { competitionId },
      include: { slots: { orderBy: slotOrder }, competition: { select: { participantType: true } } },
    });
    if (!projection) return { error: "Vorhersage nicht gefunden." };
    if (pairs.length !== slotCountForRound(projection.roundCount, 0) || pairs.some((pair, index) => pair.slotIndex !== index)) {
      return { error: "Die Paarungen passen nicht zur aktuellen Turnierbaumgrösse." };
    }
    const participantCount = await tx.participant.count({
      where: { id: { in: entrants }, type: projection.competition.participantType },
    });
    if (participantCount !== entrants.length) return { error: "Bitte nur Einträge mit dem Teilnehmertyp dieses Wettbewerbs verwenden." };
    if (entrants.length) {
      await tx.competitionParticipant.createMany({
        data: entrants.map((participantId) => ({ competitionId, participantId })),
        skipDuplicates: true,
      });
    }
    const moved: number[] = [];
    for (const pair of pairs) {
      const previous = projection.slots[pair.slotIndex];
      if (previous.homeParticipantId === pair.homeParticipantId && previous.awayParticipantId === pair.awayParticipantId) continue;
      await tx.projectionSlot.update({
        where: { id: previous.id },
        data: { homeParticipantId: pair.homeParticipantId, awayParticipantId: pair.awayParticipantId },
      });
      moved.push(pair.slotIndex);
    }
    if (!moved.length) return { success: true };

    const picks = await tx.projectionPick.findMany({ where: { projectionId: projection.id }, include: { slot: true } });
    const byUser = new Map<string, typeof picks>();
    for (const pick of picks) {
      const userPicks = byUser.get(pick.userId) ?? [];
      userPicks.push(pick);
      byUser.set(pick.userId, userPicks);
    }
    const invalidIds: string[] = [];
    for (const userPicks of byUser.values()) {
      const entries = userPicks.map((pick) => [slotKey(pick.slot.roundIndex, pick.slot.slotIndex), pick.pickedParticipantId]);
      const valid = pruneInvalidPicks(projection.roundCount, pairs, Object.fromEntries(entries));
      for (const pick of userPicks) {
        if (!valid[slotKey(pick.slot.roundIndex, pick.slot.slotIndex)]) invalidIds.push(pick.id);
      }
    }
    if (invalidIds.length) await tx.projectionPick.deleteMany({ where: { id: { in: invalidIds } } });

    const withoutStaleWinners = projection.slots.map((slot) =>
      moved.some((index) => Math.floor(index / 2 ** slot.roundIndex) === slot.slotIndex)
        ? clearProjectionWinner(slot)
        : slot
    );
    await persistProjectionWinners(tx, projection, withoutStaleWinners);
    await syncFixtureToProjection(tx, competitionId);
    return { success: true, pruned: invalidIds.length };
  }, projectionTransactionOptions);
  if (result.success) refresh(competitionId);
  return result;
}

export async function deleteProjection(competitionId: string): Promise<ProjectionActionState> {
  await requireUser(true);
  if (!idSchema.safeParse(competitionId).success) return { error: "Ungültiger Wettbewerb." };
  await prisma.projection.deleteMany({ where: { competitionId } });
  refresh(competitionId);
  return { success: true };
}

const picksSchema = z.record(z.string().regex(/^[0-5]:[0-9]{1,2}$/), idSchema)
  .refine((picks) => Object.keys(picks).length <= 63);

export async function saveProjectionPicks(competitionId: string, input: unknown): Promise<ProjectionActionState> {
  const userId = await requireUser();
  const parsed = picksSchema.safeParse(input);
  if (!idSchema.safeParse(competitionId).success || !parsed.success) return { error: "Ungültige Vorhersage." };

  const result = await prisma.$transaction(async (tx) => {
    const projection = await tx.projection.findUnique({
      where: { competitionId }, include: { slots: { orderBy: slotOrder } },
    });
    if (!projection) return { error: "Vorhersage nicht gefunden." };
    if (new Date() >= projection.deadline) return { error: "Die Abgabefrist ist abgelaufen." };
    const round0 = projection.slots.filter((slot) => slot.roundIndex === 0);
    if (round0.some((slot) => !slot.homeParticipantId || !slot.awayParticipantId)) {
      return { error: "Der Turnierbaum ist noch nicht vollständig eingerichtet." };
    }
    if (!validatePicksTree(projection.roundCount, round0, parsed.data)) {
      return { error: "Mindestens ein Tipp passt nicht zu den vorherigen Runden." };
    }
    const roundConfig = projection.roundConfig as unknown as ProjectionRound[];
    const existing = await tx.projectionPick.findMany({ where: { projectionId: projection.id, userId } });
    const previous = new Map(existing.map((pick) => [pick.slotId, pick]));
    const selectedSlots = projection.slots.filter((slot) => parsed.data[slotKey(slot.roundIndex, slot.slotIndex)]);
    await tx.projectionPick.deleteMany({
      where: { projectionId: projection.id, userId, slotId: { notIn: selectedSlots.map((slot) => slot.id) } },
    });
    const creates = [];
    for (const slot of selectedSlots) {
      const pickedParticipantId = parsed.data[slotKey(slot.roundIndex, slot.slotIndex)];
      const pointsAwarded = scoreProjectionPick(pickedParticipantId, slot.actualWinnerId, roundConfig[slot.roundIndex].points);
      const old = previous.get(slot.id);
      if (!old) {
        creates.push({ projectionId: projection.id, slotId: slot.id, userId, pickedParticipantId, pointsAwarded });
      } else if (old.pickedParticipantId !== pickedParticipantId || old.pointsAwarded !== pointsAwarded) {
        await tx.projectionPick.update({ where: { id: old.id }, data: { pickedParticipantId, pointsAwarded } });
      }
    }
    if (creates.length) await tx.projectionPick.createMany({ data: creates });
    return { success: true };
  }, projectionTransactionOptions);
  if (result.success) refresh(competitionId);
  return result;
}

export async function setSlotActualWinner(competitionId: string, slotId: string, winnerId: string | null): Promise<ProjectionActionState> {
  await requireUser(true);
  if (!z.tuple([idSchema, idSchema, idSchema.nullable()]).safeParse([competitionId, slotId, winnerId]).success) {
    return { error: "Ungültiges Spiel oder ungültiger Sieger." };
  }
  const result = await prisma.$transaction(async (tx) => {
    const projection = await tx.projection.findUnique({
      where: { competitionId }, include: { slots: { orderBy: slotOrder } },
    });
    const selected = projection?.slots.find((slot) => slot.id === slotId);
    if (!projection || !selected) return { error: "Spiel im Turnierbaum nicht gefunden." };
    const round0 = projection.slots.filter((slot) => slot.roundIndex === 0);
    const actual: PicksByCoord = {};
    const next = [];
    for (const slot of projection.slots) {
      const key = slotKey(slot.roundIndex, slot.slotIndex);
      const entrants = getEntrantsForSlot(slot.roundIndex, slot.slotIndex, round0, actual);
      let updated = slot;
      if (slot.id === slotId) {
        if (winnerId !== null && !entrants.includes(winnerId)) return { error: "Der gewählte Sieger steht in diesem Spiel nicht zur Auswahl." };
        updated = winnerId === null ? clearProjectionWinner(slot) : {
          ...slot, actualWinnerId: winnerId, manualOverride: true,
          resolvedAt: slot.manualOverride && slot.actualWinnerId === winnerId ? slot.resolvedAt : new Date(),
        };
      } else if (
        winnerId !== selected.actualWinnerId && slot.roundIndex > selected.roundIndex &&
        Math.floor(selected.slotIndex / 2 ** (slot.roundIndex - selected.roundIndex)) === slot.slotIndex &&
        slot.actualWinnerId && !entrants.includes(slot.actualWinnerId)
      ) {
        updated = clearProjectionWinner(slot);
      }
      next.push(updated);
      if (updated.actualWinnerId) actual[key] = updated.actualWinnerId;
    }
    await persistProjectionWinners(tx, projection, next);
    return { success: true };
  }, projectionTransactionOptions);
  if (result.success) refresh(competitionId);
  return result;
}

export async function syncProjectionFromFixtures(competitionId: string, force = false): Promise<ProjectionActionState> {
  await requireUser(true);
  if (!idSchema.safeParse(competitionId).success || typeof force !== "boolean") return { error: "Ungültiger Wettbewerb." };
  const found = await prisma.$transaction(
    (tx) => syncFixtureToProjection(tx, competitionId, force),
    projectionTransactionOptions,
  );
  if (!found) return { error: "Vorhersage nicht gefunden." };
  refresh(competitionId);
  return { success: true };
}
