"use client";

import { useActionState, useState } from "react";
import type { ParticipantType } from "@prisma/client";
import { createSpecialQuestion, type SpecialQuestionState } from "@/app/actions/special-questions";
import { participantTypeLabels } from "@/lib/competition-participants";
import { normalizeLocalDateTime } from "@/lib/competition-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  competitionId: string;
  participantType: ParticipantType;
}

export function AddSpecialQuestionForm({ competitionId, participantType }: Props) {
  const [state, action, pending] = useActionState((prev: SpecialQuestionState, data: FormData) => {
    normalizeLocalDateTime(data, "deadline");
    return createSpecialQuestion(prev, data);
  }, undefined);
  const [answerType, setAnswerType] = useState<ParticipantType | "NUMBER">(participantType);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Spezialtipp hinzufügen</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <input type="hidden" name="competitionId" value={competitionId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sq-question">Frage *</Label>
              <Input id="sq-question" name="question" placeholder="z.B. Wer wird Weltmeister?" required />
              {state?.errors?.question && <p className="text-xs text-destructive">{state.errors.question[0]}</p>}
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sq-description">Beschreibung (optional)</Label>
              <Input id="sq-description" name="description" placeholder="Zusätzliche Info…" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sq-type">Antworttyp</Label>
              <select
                id="sq-type"
                name="answerType"
                value={answerType}
                onChange={(e) => setAnswerType(e.target.value as ParticipantType | "NUMBER")}
                className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {Object.entries(participantTypeLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
                <option value="NUMBER">Zahl</option>
              </select>
              {answerType !== "NUMBER" && (
                <p className="text-xs text-muted-foreground">
                  Zur Auswahl stehen passende Einträge aus den Spielen oder aus der Zuordnung unter Verwaltung.
                </p>
              )}
              {state?.errors?.answerType && <p className="text-xs text-destructive">{state.errors.answerType[0]}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sq-points">Punkte *</Label>
              <Input id="sq-points" name="points" type="number" min={1} defaultValue={10} required />
              {state?.errors?.points && <p className="text-xs text-destructive">{state.errors.points[0]}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sq-deadline">Deadline *</Label>
              <Input id="sq-deadline" name="deadline" type="datetime-local" required />
              {state?.errors?.deadline && <p className="text-xs text-destructive">{state.errors.deadline[0]}</p>}
            </div>
            {answerType !== "NUMBER" && (
              <div className="space-y-1.5">
                <Label htmlFor="sq-requiredCount">Anzahl auszuwählender Antworten</Label>
                <Input id="sq-requiredCount" name="requiredCount" type="number" min={1} defaultValue={1} required />
                {state?.errors?.requiredCount && <p className="text-xs text-destructive">{state.errors.requiredCount[0]}</p>}
              </div>
            )}
            {answerType === "NUMBER" && (
              <div className="flex items-center gap-2 pt-5">
                <input type="checkbox" id="sq-tolerance" name="usePercentageTolerance" />
                <Label htmlFor="sq-tolerance" className="font-normal">Prozentuale Teilpunkte</Label>
              </div>
            )}
          </div>
          {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} size="sm">
            {pending ? "…" : "Spezialtipp erstellen"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
