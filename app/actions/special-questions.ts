"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { competitionParticipantWhere } from "@/lib/competition-participants";
import { parseToleranceTiers, resolveToleranceTiers, scoreNumericSpecialAnswer, type ToleranceTier } from "@/lib/special-question-tolerance";
import type { Prisma, SpecialQuestion } from "@prisma/client";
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

const specialQuestionSettings = z.object({
  points: z.coerce.number().pipe(z.int32().min(1, "Mindestens 1 Punkt.")),
  deadline: z.iso.datetime({ offset: true, error: "Gültige Deadline erforderlich." }).transform((value) => new Date(value)),
});
const scoringTransaction = { isolationLevel: "Serializable" } as const;

function readToleranceSettings(formData: FormData, isNumber: boolean):
  { usePercentageTolerance: boolean; percentageToleranceTiers?: ToleranceTier[] } | { error: string } {
  const usePercentageTolerance = isNumber && formData.get("usePercentageTolerance") === "on";
  if (!usePercentageTolerance) return { usePercentageTolerance };
  const deviations = formData.getAll("maxDeviationPercent");
  const awards = formData.getAll("pointsPercent");
  const toNumber = (value: FormDataEntryValue) =>
    typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  const tiers = deviations.length === awards.length ? parseToleranceTiers(deviations.map((value, index) => ({
    maxDeviationPercent: toNumber(value),
    pointsPercent: toNumber(awards[index]),
  }))) : null;
  if (!tiers) return {
    error: "Bitte mindestens eine Stufe mit einer eindeutigen Abweichung über 0 % und einem Punkteanteil von 0 bis 100 % angeben.",
  };
  return { usePercentageTolerance, percentageToleranceTiers: tiers };
}

const CreateSpecialQuestionSchema = specialQuestionSettings.extend({
  competitionId: z.string().min(1),
  question: z.string().trim().min(2, "Frage erforderlich."),
  description: z.string().trim().optional(),
  answerType: z.enum(["PLAYER", "TEAM", "COUNTRY", "NUMBER", "YES_NO"]),
  requiredCount: z.coerce.number().pipe(z.int32().min(1, "Mindestens eine Auswahl.")).default(1),
});

export type SpecialQuestionState =
  | { errors?: Record<string, string[]>; error?: string; success?: boolean }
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
  });

  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const { competitionId, question, description, answerType, points, deadline, requiredCount } =
    parsed.data;
  const type = answerType === "NUMBER" || answerType === "YES_NO"
    ? answerType
    : requiredCount > 1 ? "MULTIPLE_PARTICIPANTS" : "SINGLE_PARTICIPANT";
  const tolerance = readToleranceSettings(formData, type === "NUMBER");
  if ("error" in tolerance) return { errors: { percentageToleranceTiers: [tolerance.error] } };

  await prisma.specialQuestion.create({
    data: {
      competitionId,
      question,
      description: description || null,
      type,
      participantType: answerType === "NUMBER" || answerType === "YES_NO" ? null : answerType,
      points,
      deadline,
      requiredCount: type === "MULTIPLE_PARTICIPANTS" ? requiredCount : null,
      ...tolerance,
    },
  });

  revalidatePath(`/competitions/${competitionId}`);
  return { success: true };
}

export async function updateSpecialQuestionSettings(id: string, formData: FormData): Promise<SpecialQuestionState> {
  await requireAdmin();
  const parsed = specialQuestionSettings.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const { points, deadline } = parsed.data;

  const result = await prisma.$transaction(async (tx) => {
    const question = await tx.specialQuestion.findUnique({ where: { id } });
    if (!question) return { error: "Frage nicht gefunden." };
    if (question.correctAnswer !== null && deadline > new Date()) {
      return { error: "Ein bereits ausgewerteter Spezialtipp kann nicht wieder geöffnet werden." };
    }
    const tolerance = readToleranceSettings(formData, question.type === "NUMBER");
    if ("error" in tolerance) return { errors: { percentageToleranceTiers: [tolerance.error] } };
    const next = { ...question, points, ...tolerance };
    const tiersChanged = question.usePercentageTolerance !== next.usePercentageTolerance ||
      (next.usePercentageTolerance &&
        JSON.stringify(resolveToleranceTiers(question.percentageToleranceTiers)) !==
        JSON.stringify(resolveToleranceTiers(next.percentageToleranceTiers)));
    if (question.correctAnswer !== null && (points !== question.points || tiersChanged)) {
      const correct = answerSchemas[question.type].safeParse(parseAnswer(question.correctAnswer));
      if (!correct.success) return { error: "Die gespeicherte Lösung ist ungültig. Die Punkte wurden nicht geändert." };
      await updateAnswerPoints(tx, next, correct.data);
    }
    await tx.specialQuestion.update({ where: { id }, data: { points, deadline, ...tolerance } });
    return { competitionId: question.competitionId };
  }, scoringTransaction);
  if ("errors" in result) return { errors: result.errors };
  if (result.error) return { error: result.error };
  revalidatePath(`/competitions/${result.competitionId}`);
  return { success: true };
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

  const result = await prisma.$transaction(async (tx) => {
    const question = await tx.specialQuestion.findUnique({ where: { id: specialQuestionId } });
    if (!question) return { error: "Frage nicht gefunden." };
    if (question.correctAnswer !== null || question.deadline <= new Date()) {
      return { error: "Abgabefrist überschritten." };
    }

    const parsed = answerSchemas[question.type].safeParse(parseAnswer(answer));
    if (!parsed.success) return { error: "Bitte einen gültigen Tipp eingeben." };
    if (
      question.participantType && Array.isArray(parsed.data) &&
      question.requiredCount !== null && parsed.data.length !== question.requiredCount
    ) {
      return { error: `Bitte genau ${question.requiredCount} Einträge auswählen.` };
    }
    if (!(await validParticipantChoices(tx, question, parsed.data))) {
      return { error: "Bitte nur passende Einträge aus diesem Wettbewerb auswählen." };
    }

    const submittedAnswer = JSON.stringify(parsed.data);
    await tx.specialAnswer.upsert({
      where: { specialQuestionId_userId: { specialQuestionId, userId: session.user.id } },
      create: { specialQuestionId, userId: session.user.id, answer: submittedAnswer },
      update: { answer: submittedAnswer },
    });
    return { competitionId: question.competitionId };
  }, scoringTransaction);
  if (result.error) return { error: result.error };
  revalidatePath(`/competitions/${result.competitionId}`);
  return {};
}

// ─── Score Special Question ────────────────────────────────────────────────────

const answerSchemas = {
  SINGLE_PARTICIPANT: z.string().trim().min(1),
  MULTIPLE_PARTICIPANTS: z.array(z.string().trim().min(1)).min(1),
  NUMBER: z.number(),
  YES_NO: z.boolean(),
};

type SpecialAnswerValue = string | string[] | number | boolean;

function parseAnswer(answer: string): unknown {
  try {
    return JSON.parse(answer);
  } catch {
    return undefined;
  }
}

async function validParticipantChoices(
  tx: Prisma.TransactionClient,
  question: Pick<SpecialQuestion, "participantType" | "competitionId">,
  answer: SpecialAnswerValue,
) {
  if (!question.participantType || typeof answer === "number" || typeof answer === "boolean") return true;

  const ids = Array.isArray(answer) ? answer : [answer];
  if (new Set(ids).size !== ids.length) return false;

  const count = await tx.participant.count({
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

  const result = await prisma.$transaction(async (tx) => {
    const question = await tx.specialQuestion.findUnique({ where: { id } });
    if (!question) return { error: "Frage nicht gefunden." };
    if (question.deadline > new Date()) return { error: "Die Abgabefrist läuft noch." };

    const parsed = answerSchemas[question.type].safeParse(parseAnswer(correctAnswer));
    if (!parsed.success) return { error: "Bitte eine gültige Lösung eingeben." };
    const correct = parsed.data;
    if (!(await validParticipantChoices(tx, question, correct))) {
      return { error: "Bitte nur passende Einträge aus diesem Wettbewerb auswählen." };
    }

    await updateAnswerPoints(tx, question, correct);
    await tx.specialQuestion.update({ where: { id }, data: { correctAnswer: JSON.stringify(correct) } });
    return { competitionId: question.competitionId };
  }, scoringTransaction);
  if (result.error) return { error: result.error };
  revalidatePath(`/competitions/${result.competitionId}`);
  return {};
}

async function updateAnswerPoints(
  tx: Prisma.TransactionClient,
  question: Pick<SpecialQuestion, "id" | "type" | "points" | "usePercentageTolerance" | "percentageToleranceTiers">,
  correct: SpecialAnswerValue,
) {
  const answers = await tx.specialAnswer.findMany({
    where: { specialQuestionId: question.id },
    select: { id: true, answer: true, pointsAwarded: true },
  });
  const tiers = question.type === "NUMBER" && question.usePercentageTolerance
    ? resolveToleranceTiers(question.percentageToleranceTiers) : [];
  for (const ans of answers) {
    const given = parseAnswer(ans.answer);
    let points = 0;

    if (question.type === "SINGLE_PARTICIPANT" || question.type === "YES_NO") {
      if (given === correct) points = question.points;
    } else if (Array.isArray(correct) && Array.isArray(given)) {
      const correctIds = new Set(correct);
      const givenIds = new Set(given);
      const hits = [...correctIds].filter((id) => givenIds.has(id)).length;
      points = Math.round(hits * (question.points / correctIds.size));
    } else if (typeof correct === "number" && typeof given === "number") {
      points = scoreNumericSpecialAnswer(given, correct, question.points, tiers);
    }

    if (points !== ans.pointsAwarded) {
      await tx.specialAnswer.update({ where: { id: ans.id }, data: { pointsAwarded: points } });
    }
  }
}
