"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Nicht angemeldet.");
  if (session.user.role !== "ADMIN") throw new Error("Keine Berechtigung.");
}

const ParticipantSchema = z.object({
  name: z.string().trim().min(1, "Name erforderlich."),
  shortName: z.string().trim().optional(),
  type: z.enum(["PLAYER", "COUNTRY", "TEAM"]),
  firstName: z.string().trim().optional(),
  lastName: z.string().trim().optional(),
  nickname: z.string().trim().optional(),
  country: z.string().trim().optional(),
  worldRank: z.union([
    z.literal(""),
    z.coerce.number().int().positive(),
  ], { error: "Ungültiger Weltranglistenplatz." }).optional(),
  imageUrl: z.string().trim().pipe(z.union([
    z.literal(""),
    z.url(),
  ], { error: "Ungültige URL." })).optional(),
});

export type ParticipantState =
  | { success?: boolean; errors?: Record<string, string[]>; error?: string }
  | undefined;

function participantData({
  name, shortName, type, firstName, lastName, nickname, country, worldRank, imageUrl,
}: z.infer<typeof ParticipantSchema>) {
  return {
    name,
    shortName: shortName || null,
    type,
    firstName: firstName || null,
    lastName: lastName || null,
    nickname: nickname || null,
    country: country || null,
    worldRank: typeof worldRank === "number" ? worldRank : null,
    imageUrl: imageUrl || null,
  };
}

function findDuplicate(name: string, type: z.infer<typeof ParticipantSchema>["type"], id?: string) {
  return prisma.participant.findFirst({
    where: {
      type,
      name: { equals: name.replace(/[%_\\]/g, "\\$&"), mode: "insensitive" },
      ...(id ? { id: { not: id } } : {}),
    },
    select: { id: true },
  });
}

export async function createParticipant(
  _prev: ParticipantState,
  formData: FormData
): Promise<ParticipantState> {
  await requireAdmin();

  const parsed = ParticipantSchema.extend({
    competitionId: z.string().regex(/^[a-zA-Z0-9_-]+$/).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const { name, type, competitionId } = parsed.data;
  if (await findDuplicate(name, type)) {
    return { errors: { name: ["Dieser Name ist für den gewählten Typ bereits vergeben."] } };
  }

  if (competitionId && !(await prisma.competition.findUnique({ where: { id: competitionId }, select: { id: true } }))) {
    return { error: "Wettbewerb nicht gefunden." };
  }

  await prisma.participant.create({
    data: {
      ...participantData(parsed.data),
      ...(competitionId ? { competitionEntries: { create: { competitionId } } } : {}),
    },
  });
  revalidatePath("/admin/participants");
  if (competitionId) revalidatePath(`/competitions/${competitionId}`);
  return { success: true };
}

export async function addCompetitionParticipant(
  _prev: ParticipantState,
  formData: FormData
): Promise<ParticipantState> {
  await requireAdmin();

  const parsed = z.object({
    competitionId: z.string().regex(/^[a-zA-Z0-9_-]+$/),
    participantId: z.string().min(1),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Bitte einen Eintrag auswählen." };

  const { competitionId, participantId } = parsed.data;
  const [competition, participant] = await Promise.all([
    prisma.competition.findUnique({ where: { id: competitionId }, select: { id: true } }),
    prisma.participant.findUnique({ where: { id: participantId }, select: { id: true } }),
  ]);
  if (!competition || !participant) return { error: "Wettbewerb oder Eintrag nicht gefunden." };

  await prisma.competitionParticipant.createMany({ data: parsed.data, skipDuplicates: true });
  revalidatePath(`/competitions/${competitionId}`);
  return { success: true };
}

export async function updateParticipant(
  _prev: ParticipantState,
  formData: FormData
): Promise<ParticipantState> {
  await requireAdmin();

  const parsed = ParticipantSchema.extend({ id: z.string().min(1) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const { id, name, type } = parsed.data;
  if (await findDuplicate(name, type, id)) {
    return { errors: { name: ["Dieser Name ist für den gewählten Typ bereits vergeben."] } };
  }

  const { count } = await prisma.participant.updateMany({
    where: { id },
    data: participantData(parsed.data),
  });
  if (!count) return { error: "Eintrag nicht gefunden." };

  revalidatePath("/admin/participants");
  revalidatePath("/competitions");
  revalidatePath("/competitions/[id]", "page");
  return { success: true };
}

export async function deleteParticipant(id: string): Promise<{ error?: string }> {
  await requireAdmin();
  try {
    await prisma.participant.delete({ where: { id } });
  } catch {
    return { error: "Teilnehmer konnte nicht gelöscht werden (möglicherweise noch in Verwendung)." };
  }
  revalidatePath("/admin/participants");
  revalidatePath("/competitions/[id]", "page");
  return {};
}
