"use client";

import { useState, useTransition } from "react";
import type { ParticipantType, SpecialQuestionType } from "@prisma/client";
import { submitSpecialAnswer, scoreSpecialQuestion, deleteSpecialQuestion } from "@/app/actions/special-questions";
import { participantTypeLabels } from "@/lib/competition-participants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Check, Lock, Settings, Trash2 } from "lucide-react";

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
  const locked = question.deadline <= new Date();
  const scored = question.correctAnswer !== null;

  const [given] = useState(() => parseAnswer(existingAnswer?.answer));
  const [correct] = useState(() => parseAnswer(question.correctAnswer));
  const [singleSelected, setSingleSelected] = useState(typeof given === "string" ? given : "");
  const [multiSelected, setMultiSelected] = useState<string[]>(Array.isArray(given) ? given : []);
  const [numberValue, setNumberValue] = useState(typeof given === "number" ? String(given) : "");
  const [correctInput, setCorrectInput] = useState(
    typeof correct === "string" || typeof correct === "number" ? String(correct) : ""
  );
  const [correctMulti, setCorrectMulti] = useState<string[]>(Array.isArray(correct) ? correct : []);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const label = question.participantType ? participantTypeLabels[question.participantType] : "Teilnehmer";
  const participantIds = new Set(participants.map((participant) => participant.id));
  const canSubmit = question.type === "NUMBER"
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
      : Number(correctInput);
    setError(null);
    startTransition(async () => {
      const result = await scoreSpecialQuestion(question.id, JSON.stringify(answer));
      if (result.error) setError(result.error);
    });
  }

  const canScore = question.type === "NUMBER"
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
          <div className="flex-1">
            <CardTitle className="text-sm font-semibold">{question.question}</CardTitle>
            {question.description && (
              <p className="text-xs text-muted-foreground mt-0.5">{question.description}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="outline">{question.points} Pkt.</Badge>
            {locked && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
            {isAdmin && (
              <Button variant="ghost" size="icon" onClick={handleDelete} disabled={isPending} title="Löschen">
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </Button>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Deadline: {new Date(question.deadline).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* User answer input */}
        {!locked && (
          <div className="space-y-2">
            {question.type === "SINGLE_PARTICIPANT" && (
              <select
                aria-label={`${label} auswählen`}
                value={participantIds.has(singleSelected) ? singleSelected : ""}
                disabled={!participants.length}
                onChange={(e) => setSingleSelected(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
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
                    className={`rounded-md border px-2 py-1 text-xs transition-colors ${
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
                aria-label="Zahl eingeben"
                value={numberValue}
                onChange={(e) => setNumberValue(e.target.value)}
                placeholder="Zahl eingeben…"
                className="max-w-[160px]"
              />
            )}
            {question.type !== "NUMBER" && !participants.length && (
              <p className="text-xs text-muted-foreground">Noch keine passenden Einträge zur Auswahl.</p>
            )}
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={handleSubmit} disabled={isPending || !canSubmit}>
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
                className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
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
            ) : (
              <Input
                type="number"
                aria-label="Korrekte Zahl"
                value={correctInput}
                onChange={(e) => setCorrectInput(e.target.value)}
                placeholder="Korrekte Zahl"
                className="max-w-[160px]"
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
  if (type === "SINGLE_PARTICIPANT" && typeof parsed === "string") {
    return <span>{participants.find((p) => p.id === parsed)?.name ?? parsed}</span>;
  }
  if (type === "MULTIPLE_PARTICIPANTS" && Array.isArray(parsed)) {
    const names = parsed.map((id) => participants.find((p) => p.id === id)?.name ?? id);
    return <span>{names.join(", ")}</span>;
  }
  return <span>{typeof parsed === "number" ? String(parsed) : answer}</span>;
}
