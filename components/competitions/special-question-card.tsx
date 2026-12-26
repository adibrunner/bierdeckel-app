"use client";

import { useActionState, useState, useTransition } from "react";
import type { ParticipantType, SpecialQuestionType } from "@prisma/client";
import {
  submitSpecialAnswer, scoreSpecialQuestion, deleteSpecialQuestion, updateSpecialQuestionSettings, type SpecialQuestionState,
} from "@/app/actions/special-questions";
import { participantTypeLabels } from "@/lib/competition-participants";
import { normalizeLocalDateTime, toLocalDateTimeInput } from "@/lib/competition-time";
import { resolveToleranceTiers } from "@/lib/special-question-tolerance";
import { CompetitionTime } from "@/components/competitions/competition-time";
import { ToleranceTierFields } from "@/components/competitions/tolerance-tier-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Check, Lock, Pencil, Settings, Trash2 } from "lucide-react";

interface Participant {
  id: string;
  name: string;
}

interface ExistingAnswer {
  answer: string;
  pointsAwarded: number | null;
}

interface Props {
  question: {
    id: string;
    competitionId: string;
    question: string;
    description: string | null;
    type: SpecialQuestionType;
    participantType: ParticipantType | null;
    points: number;
    deadline: Date;
    requiredCount: number | null;
    usePercentageTolerance: boolean;
    percentageToleranceTiers: unknown;
    correctAnswer: string | null;
  };
  participants: Participant[];
  existingAnswer?: ExistingAnswer;
  isAdmin: boolean;
}

function parseAnswer(answer?: string | null): unknown {
  try {
    return answer ? JSON.parse(answer) : undefined;
  } catch {
    return undefined;
  }
}

export function SpecialQuestionCard({ question, participants, existingAnswer, isAdmin }: Props) {
  const scored = question.correctAnswer !== null;
  const locked = scored || question.deadline <= new Date();
  const tiers = question.type === "NUMBER" && question.usePercentageTolerance
    ? resolveToleranceTiers(question.percentageToleranceTiers) : null;

  const [given] = useState(() => parseAnswer(existingAnswer?.answer));
  const [correct] = useState(() => parseAnswer(question.correctAnswer));
  const [singleSelected, setSingleSelected] = useState(typeof given === "string" ? given : "");
  const [multiSelected, setMultiSelected] = useState<string[]>(Array.isArray(given) ? given : []);
  const [numberValue, setNumberValue] = useState(typeof given === "number" ? String(given) : "");
  const [yesNoValue, setYesNoValue] = useState(typeof given === "boolean" ? given : null);
  const [correctYesNo, setCorrectYesNo] = useState(typeof correct === "boolean" ? correct : null);
  const [correctInput, setCorrectInput] = useState(
    typeof correct === "string" || typeof correct === "number" ? String(correct) : ""
  );
  const [correctMulti, setCorrectMulti] = useState<string[]>(Array.isArray(correct) ? correct : []);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const label = question.participantType ? participantTypeLabels[question.participantType] : "Teilnehmer";
  const participantIds = new Set(participants.map((participant) => participant.id));
  const canSubmit = question.type === "YES_NO" ? yesNoValue !== null : question.type === "NUMBER"
    ? numberValue.trim() !== "" && Number.isFinite(Number(numberValue))
    : question.type === "SINGLE_PARTICIPANT"
      ? participantIds.has(singleSelected)
      : multiSelected.length > 0 && multiSelected.every((id) => participantIds.has(id)) &&
        (!question.participantType || question.requiredCount === null || multiSelected.length === question.requiredCount);

  function toggleMulti(id: string) {
    setMultiSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (question.requiredCount && prev.length >= question.requiredCount) return prev;
      return [...prev, id];
    });
  }

  function handleSubmit() {
    let answer: string;
    if (question.type === "SINGLE_PARTICIPANT") answer = JSON.stringify(singleSelected);
    else if (question.type === "MULTIPLE_PARTICIPANTS") answer = JSON.stringify(multiSelected);
    else if (question.type === "YES_NO") answer = JSON.stringify(yesNoValue);
    else answer = JSON.stringify(Number(numberValue));

    setError(null);
    startTransition(async () => {
      const result = await submitSpecialAnswer(question.id, answer);
      if (result.error) { setError(result.error); return; }
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  }

  function handleScore() {
    const answer = question.type === "SINGLE_PARTICIPANT" ? correctInput
      : question.type === "MULTIPLE_PARTICIPANTS" ? correctMulti
      : question.type === "YES_NO" ? correctYesNo
      : Number(correctInput);
    setError(null);
    startTransition(async () => {
      const result = await scoreSpecialQuestion(question.id, JSON.stringify(answer));
      if (result.error) setError(result.error);
    });
  }

  const canScore = question.type === "YES_NO" ? correctYesNo !== null : question.type === "NUMBER"
    ? correctInput.trim() !== "" && Number.isFinite(Number(correctInput))
    : question.type === "SINGLE_PARTICIPANT"
      ? participantIds.has(correctInput)
      : correctMulti.length > 0 && correctMulti.every((id) => participantIds.has(id));

  function handleDelete() {
    if (!confirm("Spezialtipp wirklich löschen?")) return;
    startTransition(() => deleteSpecialQuestion(question.id, question.competitionId));
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 max-md:[overflow-wrap:anywhere]">
            <CardTitle className="text-sm font-semibold">{question.question}</CardTitle>
            {question.description && (
              <p className="text-xs text-muted-foreground mt-0.5">{question.description}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="outline">{question.points} Pkt.</Badge>
            {locked && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
            {isAdmin && (
              <>
                <Button
                  type="button" variant="ghost" size="icon" aria-label="Spezialtipp bearbeiten" title="Spezialtipp bearbeiten"
                  aria-expanded={editing} disabled={isPending} onClick={() => setEditing(!editing)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="icon" onClick={handleDelete} disabled={isPending} title="Löschen">
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              </>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Deadline: <CompetitionTime instant={question.deadline} />
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {tiers && (
          <div className="space-y-1 text-xs text-muted-foreground">
            <h3 className="font-semibold text-foreground">Prozentuale Teilpunkte</h3>
            <ul className="list-inside list-disc">
              <li>Exakte Antwort: 100 % der Punkte</li>
              {tiers.map(({ maxDeviationPercent, pointsPercent }) => (
                <li key={maxDeviationPercent}>Bis {maxDeviationPercent} % Abweichung: {pointsPercent} % der Punkte</li>
              ))}
            </ul>
            <p>Teilpunkte gibt es nur bei einer positiven Lösung. Es zählt die kleinste passende Stufe, ausserhalb aller Stufen gibt es keine Punkte.</p>
          </div>
        )}
        {isAdmin && editing && (
          <SpecialQuestionSettingsForm question={question} onClose={() => setEditing(false)} />
        )}
        {/* User answer input */}
        {!locked && (
          <div className="space-y-2">
            {question.type === "SINGLE_PARTICIPANT" && (
              <select
                aria-label={`${label} auswählen`}
                value={participantIds.has(singleSelected) ? singleSelected : ""}
                disabled={!participants.length}
                onChange={(e) => setSingleSelected(e.target.value)}
                className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-1.5 text-base shadow-sm focus:outline-none focus:ring-1 focus:ring-ring md:min-h-0 md:text-sm"
              >
                <option value="">– {label} auswählen –</option>
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}
            {question.type === "MULTIPLE_PARTICIPANTS" && (
              <div className="flex flex-wrap gap-2">
                {participants.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={multiSelected.includes(p.id)}
                    onClick={() => toggleMulti(p.id)}
                    className={`min-h-9 rounded-md border px-3 py-1 text-xs transition-colors md:min-h-0 md:px-2 ${
                      multiSelected.includes(p.id)
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input hover:bg-muted"
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
                <p className="text-xs text-muted-foreground w-full">
                  {multiSelected.length} / {question.requiredCount ?? "?"} ausgewählt
                </p>
              </div>
            )}
            {question.type === "NUMBER" && (
              <Input
                type="number"
                inputMode="numeric"
                aria-label="Zahl eingeben"
                value={numberValue}
                onChange={(e) => setNumberValue(e.target.value)}
                placeholder="Zahl eingeben…"
                className="max-w-[160px] max-md:h-11"
              />
            )}
            {question.type === "YES_NO" && (
              <YesNoOptions legend="Dein Tipp" value={yesNoValue} onChange={setYesNoValue} disabled={isPending} />
            )}
            {(question.type === "SINGLE_PARTICIPANT" || question.type === "MULTIPLE_PARTICIPANTS") && !participants.length && (
              <p className="text-xs text-muted-foreground">Noch keine passenden Einträge zur Auswahl.</p>
            )}
            <div className="flex items-center gap-2">
              <Button size="sm" className="max-md:min-h-11" onClick={handleSubmit} disabled={isPending || !canSubmit}>
                <Check className="h-3.5 w-3.5 mr-1" />
                Speichern
              </Button>
              {saved && <span className="text-xs text-green-600">Gespeichert</span>}
            </div>
          </div>
        )}

        {/* Locked: show existing answer */}
        {locked && existingAnswer && (
          <div className="text-sm">
            <span className="text-muted-foreground">Dein Tipp: </span>
            <AnswerDisplay answer={existingAnswer.answer} type={question.type} participants={participants} />
            {existingAnswer.pointsAwarded !== null && (
              <span className="ml-2 font-semibold">{existingAnswer.pointsAwarded} Pkt.</span>
            )}
          </div>
        )}
        {locked && !existingAnswer && (
          <p className="text-xs text-muted-foreground">Kein Tipp abgegeben.</p>
        )}

        {/* Admin: enter correct answer */}
        {isAdmin && locked && (
          <div className="border-t pt-3 space-y-2">
            <p className="text-xs font-medium flex items-center gap-1">
              <Settings className="h-3.5 w-3.5" /> Lösung eintragen
            </p>
            {scored && question.correctAnswer ? (
              <p className="text-sm">
                <AnswerDisplay answer={question.correctAnswer} type={question.type} participants={participants} />
              </p>
            ) : question.type === "SINGLE_PARTICIPANT" ? (
              <select
                aria-label={question.participantType ? `Lösung (${label})` : "Richtiger Teilnehmer"}
                value={participantIds.has(correctInput) ? correctInput : ""}
                disabled={!participants.length}
                onChange={(e) => setCorrectInput(e.target.value)}
                className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-1.5 text-base shadow-sm focus:outline-none focus:ring-1 focus:ring-ring md:min-h-0 md:text-sm"
              >
                <option value="">– Lösung auswählen –</option>
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            ) : question.type === "MULTIPLE_PARTICIPANTS" ? (
              <div className="flex flex-wrap gap-2">
                {participants.map((p) => (
                  <Button
                    key={p.id}
                    type="button"
                    size="sm"
                    className="max-md:min-h-9"
                    variant={correctMulti.includes(p.id) ? "default" : "outline"}
                    aria-pressed={correctMulti.includes(p.id)}
                    onClick={() => setCorrectMulti((selected) =>
                      selected.includes(p.id) ? selected.filter((id) => id !== p.id) : [...selected, p.id]
                    )}
                  >
                    {p.name}
                  </Button>
                ))}
                {!participants.length && <p className="text-xs text-muted-foreground">Noch keine Einträge zur Auswahl.</p>}
              </div>
            ) : question.type === "YES_NO" ? (
              <YesNoOptions legend="Richtige Antwort" value={correctYesNo} onChange={setCorrectYesNo} disabled={isPending} />
            ) : (
              <Input
                type="number"
                inputMode="numeric"
                aria-label="Korrekte Zahl"
                value={correctInput}
                onChange={(e) => setCorrectInput(e.target.value)}
                placeholder="Korrekte Zahl"
                className="max-w-[160px] max-md:h-11"
              />
            )}
            <Button size="sm" variant="outline" onClick={handleScore} disabled={isPending || scored || !canScore}>
              {scored ? "Bereits ausgewertet" : "Auswerten & Punkte vergeben"}
            </Button>
          </div>
        )}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

function SpecialQuestionSettingsForm({
  question, onClose,
}: {
  question: Pick<Props["question"], "id" | "points" | "deadline" | "correctAnswer" |
    "type" | "usePercentageTolerance" | "percentageToleranceTiers">;
  onClose: () => void;
}) {
  const localDeadline = toLocalDateTimeInput(question.deadline);
  const [points, setPoints] = useState(String(question.points));
  const [deadline, setDeadline] = useState(localDeadline);
  const [state, action, pending] = useActionState(async (_prev: SpecialQuestionState, data: FormData) => {
    if (data.get("deadline") === localDeadline) data.set("deadline", question.deadline.toISOString());
    else normalizeLocalDateTime(data, "deadline");
    const result = await updateSpecialQuestionSettings(question.id, data);
    if (result?.success) onClose();
    return result;
  }, undefined);
  const pointsId = `special-points-${question.id}`;
  const deadlineId = `special-deadline-${question.id}`;

  return (
    <form action={action} className="space-y-3 rounded-md border p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={pointsId}>Punkte</Label>
          <Input id={pointsId} name="points" type="number" inputMode="numeric" min={1} step={1} value={points} onChange={(e) => setPoints(e.target.value)} required />
          {state?.errors?.points && <p role="alert" className="text-xs text-destructive">{state.errors.points[0]}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={deadlineId}>Deadline</Label>
          <Input id={deadlineId} name="deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} required />
          {state?.errors?.deadline && <p role="alert" className="text-xs text-destructive">{state.errors.deadline[0]}</p>}
        </div>
      </div>
      {question.type === "NUMBER" && (
        <ToleranceTierFields
          initialEnabled={question.usePercentageTolerance}
          initialTiers={resolveToleranceTiers(question.percentageToleranceTiers)}
          error={state?.errors?.percentageToleranceTiers?.[0]}
        />
      )}
      {question.correctAnswer !== null && (
        <p className="text-xs text-muted-foreground">
          Die vergebenen Punkte werden neu berechnet. Der Spezialtipp bleibt geschlossen.
        </p>
      )}
      {state?.error && <p role="alert" className="text-xs text-destructive">{state.error}</p>}
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={pending}>Änderungen speichern</Button>
        <Button size="sm" type="button" variant="ghost" disabled={pending} onClick={onClose}>Abbrechen</Button>
      </div>
    </form>
  );
}

function yesNoLabel(value: boolean) {
  return value ? "Ja" : "Nein";
}

function YesNoOptions({ legend, value, onChange, disabled }: {
  legend: string;
  value: boolean | null;
  onChange: (value: boolean) => void;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-2 text-xs text-muted-foreground">{legend}</legend>
      <div className="inline-flex w-full rounded-lg border p-0.5 md:w-auto">
        {[true, false].map((option) => (
          <Button key={String(option)} type="button" size="sm" variant={value === option ? "default" : "ghost"}
            aria-pressed={value === option} className="min-h-10 flex-1 md:min-h-0" onClick={() => onChange(option)}>
            {yesNoLabel(option)}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function AnswerDisplay({
  answer,
  type,
  participants,
}: {
  answer: string;
  type: string;
  participants: Participant[];
}) {
  const parsed = parseAnswer(answer);
  if (type === "YES_NO" && typeof parsed === "boolean") {
    return <span>{yesNoLabel(parsed)}</span>;
  }
  if (type === "SINGLE_PARTICIPANT" && typeof parsed === "string") {
    return <span>{participants.find((p) => p.id === parsed)?.name ?? parsed}</span>;
  }
  if (type === "MULTIPLE_PARTICIPANTS" && Array.isArray(parsed)) {
    const names = parsed.map((id) => participants.find((p) => p.id === id)?.name ?? id);
    return <span>{names.join(", ")}</span>;
  }
  return <span>{typeof parsed === "number" ? String(parsed) : answer}</span>;
}
