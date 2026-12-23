"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { competitionParticipantWhere } from "@/lib/competition-participants";
import type { SpecialQuestion } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

async function requireAuth() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Nicht angemeldet.");
  return session;
}

async function requireAdmin() {
  const session = await requireAuth();
  if (session.user.role !== "ADMIN") throw new Error("Keine Berechtigung.");
  return session;
}

// ─── Create Special Question ───────────────────────────────────────────────────

const CreateSpecialQuestionSchema = z.object({
  competitionId: z.string().min(1),
  question: z.string().trim().min(2, "Frage erforderlich."),
  description: z.string().trim().optional(),
  answerType: z.enum(["PLAYER", "TEAM", "COUNTRY", "NUMBER"]),
  points: z.coerce.number().int().min(1, "Mindestens 1 Punkt."),
  deadline: z.string().refine((value) => Number.isFinite(Date.parse(value)), "Gültige Deadline erforderlich."),
  requiredCount: z.coerce.number().pipe(z.int32().min(1, "Mindestens eine Auswahl.")).default(1),
  usePercentageTolerance: z.coerce.boolean().default(false),
});

export type SpecialQuestionState =
  | { errors?: Record<string, string[]>; error?: string }
  | undefined;

export async function createSpecialQuestion(
  _prev: SpecialQuestionState,
  formData: FormData
): Promise<SpecialQuestionState> {
  await requireAdmin();

  const parsed = CreateSpecialQuestionSchema.safeParse({
    competitionId: formData.get("competitionId"),
    question: formData.get("question"),
    description: formData.get("description") || undefined,
    answerType: formData.get("answerType"),
    points: formData.get("points"),
    deadline: formData.get("deadline"),
    requiredCount: formData.get("requiredCount") || undefined,
    usePercentageTolerance: formData.get("usePercentageTolerance") === "on",
  });

  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const { competitionId, question, description, answerType, points, deadline, requiredCount, usePercentageTolerance } =
    parsed.data;
  const type = answerType === "NUMBER" ? "NUMBER" : requiredCount > 1 ? "MULTIPLE_PARTICIPANTS" : "SINGLE_PARTICIPANT";

  await prisma.specialQuestion.create({
    data: {
      competitionId,
      question,
      description: description || null,
      type,
      participantType: answerType === "NUMBER" ? null : answerType,
      points,
      deadline: new Date(deadline),
      requiredCount: type === "MULTIPLE_PARTICIPANTS" ? requiredCount : null,
      usePercentageTolerance: type === "NUMBER" && usePercentageTolerance,
    },
  });

  revalidatePath(`/competitions/${competitionId}`);
}

export async function deleteSpecialQuestion(id: string, competitionId: string) {
  await requireAdmin();
  await prisma.specialQuestion.delete({ where: { id } });
  revalidatePath(`/competitions/${competitionId}`);
}

// ─── Submit Special Answer ─────────────────────────────────────────────────────

export async function submitSpecialAnswer(
  specialQuestionId: string,
  answer: string
): Promise<{ error?: string }> {
  const session = await requireAuth();

  const question = await prisma.specialQuestion.findUnique({
    where: { id: specialQuestionId },
  });
  if (!question) return { error: "Frage nicht gefunden." };
  if (question.deadline <= new Date()) return { error: "Abgabefrist überschritten." };

  const parsed = answerSchemas[question.type].safeParse(parseAnswer(answer));
  if (!parsed.success) return { error: "Bitte einen gültigen Tipp eingeben." };
  if (
    question.participantType && Array.isArray(parsed.data) &&
    question.requiredCount !== null && parsed.data.length !== question.requiredCount
  ) {
    return { error: `Bitte genau ${question.requiredCount} Einträge auswählen.` };
  }
  if (!(await validParticipantChoices(question, parsed.data))) {
    return { error: "Bitte nur passende Einträge aus diesem Wettbewerb auswählen." };
  }

  const submittedAnswer = JSON.stringify(parsed.data);
  await prisma.specialAnswer.upsert({
    where: { specialQuestionId_userId: { specialQuestionId, userId: session.user.id } },
    create: { specialQuestionId, userId: session.user.id, answer: submittedAnswer },
    update: { answer: submittedAnswer },
  });

  revalidatePath(`/competitions/${question.competitionId}`);
  return {};
}

// ─── Score Special Question ────────────────────────────────────────────────────

const answerSchemas = {
  SINGLE_PARTICIPANT: z.string().trim().min(1),
  MULTIPLE_PARTICIPANTS: z.array(z.string().trim().min(1)).min(1),
  NUMBER: z.number(),
};

function parseAnswer(answer: string): unknown {
  try {
    return JSON.parse(answer);
  } catch {
    return undefined;
  }
}

async function validParticipantChoices(
  question: Pick<SpecialQuestion, "participantType" | "competitionId">,
  answer: string | string[] | number,
) {
  if (!question.participantType || typeof answer === "number") return true;

  const ids = Array.isArray(answer) ? answer : [answer];
  if (new Set(ids).size !== ids.length) return false;

  const count = await prisma.participant.count({
    where: {
      ...competitionParticipantWhere(question.competitionId),
      id: { in: ids },
      type: question.participantType,
    },
  });
  return count === ids.length;
}

export async function scoreSpecialQuestion(
  id: string,
  correctAnswer: string
): Promise<{ error?: string }> {
  await requireAdmin();

  const question = await prisma.specialQuestion.findUnique({
    where: { id },
    include: { answers: true },
  });
  if (!question) return { error: "Frage nicht gefunden." };

  const parsed = answerSchemas[question.type].safeParse(parseAnswer(correctAnswer));
  if (!parsed.success) return { error: "Bitte eine gültige Lösung eingeben." };
  const correct = parsed.data;
  if (!(await validParticipantChoices(question, correct))) {
    return { error: "Bitte nur passende Einträge aus diesem Wettbewerb auswählen." };
  }

  const answerUpdates = question.answers.map((ans) => {
    const given = parseAnswer(ans.answer);
    let points = 0;

    if (question.type === "SINGLE_PARTICIPANT") {
      if (given === correct) points = question.points;
    } else if (Array.isArray(correct) && Array.isArray(given)) {
      const correctIds = new Set(correct);
      const givenIds = new Set(given);
      const hits = [...correctIds].filter((id) => givenIds.has(id)).length;
      points = Math.round(hits * (question.points / correctIds.size));
    } else if (typeof correct === "number" && typeof given === "number") {
      const diff = Math.abs(given - correct);
      if (diff === 0) {
        points = question.points;
      } else if (question.usePercentageTolerance && correct > 0) {
        const pct = (diff / correct) * 100;
        if (pct <= 2) points = Math.round(question.points * 0.9);
        else if (pct <= 5) points = Math.round(question.points * 0.5);
        else if (pct <= 10) points = Math.round(question.points * 0.25);
        else if (pct <= 20) points = Math.round(question.points * 0.1);
      }
    }

    return prisma.specialAnswer.update({
      where: { id: ans.id },
      data: { pointsAwarded: points },
    });
  });

  await prisma.$transaction([
    prisma.specialQuestion.update({ where: { id }, data: { correctAnswer: JSON.stringify(correct) } }),
    ...answerUpdates,
  ]);

  revalidatePath(`/competitions/${question.competitionId}`);
  return {};
}
