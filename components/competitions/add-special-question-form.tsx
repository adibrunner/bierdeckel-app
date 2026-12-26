"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import type { ParticipantType } from "@prisma/client";
import { createSpecialQuestion, type SpecialQuestionState } from "@/app/actions/special-questions";
import { participantTypeLabels } from "@/lib/competition-participants";
import { normalizeLocalDateTime } from "@/lib/competition-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToleranceTierFields } from "@/components/competitions/tolerance-tier-fields";

interface Props {
  competitionId: string;
  participantType: ParticipantType;
}

type AnswerType = ParticipantType | "NUMBER" | "YES_NO";

export function AddSpecialQuestionForm({ competitionId, participantType }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [state, action, pending] = useActionState(async (prev: SpecialQuestionState, data: FormData) => {
    normalizeLocalDateTime(data, "deadline");
    const result = await createSpecialQuestion(prev, data);
    if (result?.success) {
      formRef.current?.reset();
      setFormVersion((version) => version + 1);
    }
    return result;
  }, undefined);
  const [answerType, setAnswerType] = useState<AnswerType>(participantType);
  const usesParticipants = answerType !== "NUMBER" && answerType !== "YES_NO";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Spezialtipp hinzufügen</CardTitle>
      </CardHeader>
      <CardContent>
        <form ref={formRef} onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => action(data));
        }} className="space-y-4">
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
                onChange={(e) => setAnswerType(e.target.value as AnswerType)}
                className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-1.5 text-base shadow-sm focus:outline-none focus:ring-1 focus:ring-ring md:min-h-0 md:text-sm"
              >
                {Object.entries(participantTypeLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
                <option value="NUMBER">Zahl</option>
                <option value="YES_NO">Ja/Nein</option>
              </select>
              {usesParticipants && (
                <p className="text-xs text-muted-foreground">
                  Zur Auswahl stehen passende Einträge aus den Spielen oder aus der Zuordnung unter Verwaltung.
                </p>
              )}
              {state?.errors?.answerType && <p className="text-xs text-destructive">{state.errors.answerType[0]}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sq-points">Punkte *</Label>
              <Input id="sq-points" name="points" type="number" inputMode="numeric" min={1} defaultValue={10} required />
              {state?.errors?.points && <p className="text-xs text-destructive">{state.errors.points[0]}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sq-deadline">Deadline *</Label>
              <Input id="sq-deadline" name="deadline" type="datetime-local" required />
              {state?.errors?.deadline && <p className="text-xs text-destructive">{state.errors.deadline[0]}</p>}
            </div>
            {usesParticipants && (
              <div className="space-y-1.5">
                <Label htmlFor="sq-requiredCount">Anzahl auszuwählender Antworten</Label>
                <Input id="sq-requiredCount" name="requiredCount" type="number" inputMode="numeric" min={1} defaultValue={1} required />
                {state?.errors?.requiredCount && <p className="text-xs text-destructive">{state.errors.requiredCount[0]}</p>}
              </div>
            )}
          </div>
          {answerType === "NUMBER" && (
            <ToleranceTierFields key={formVersion} error={state?.errors?.percentageToleranceTiers?.[0]} />
          )}
          {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} size="sm">
            {pending ? "…" : "Spezialtipp erstellen"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
