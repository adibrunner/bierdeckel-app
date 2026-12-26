"use client";

import { useActionState, useState, useTransition } from "react";
import { deleteProjection, saveProjectionTree, upsertProjectionConfig, type ProjectionActionState } from "@/app/actions/projections";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeLocalDateTime, toLocalDateTimeInput } from "@/lib/competition-time";
import { defaultProjectionTitle, defaultRoundConfig, projectionDisplayTitle, slotCountForRound, type ProjectionPair, type ProjectionRound } from "@/lib/projection";

interface Props {
  competitionId: string;
  projection: { title: string; deadline: Date; roundCount: number; roundConfig: ProjectionRound[] } | null;
  pairs: ProjectionPair[];
  participants: { id: string; name: string }[];
  rounds: { id: string; name: string; fixtures: Omit<ProjectionPair, "slotIndex">[] }[];
}

const selectClass = "min-h-11 w-full rounded-md border border-input bg-background px-3 py-1.5 text-base md:min-h-0 md:text-sm";

export function ProjectionAdminPanel({ competitionId, projection, pairs, participants, rounds }: Props) {
  const [editing, setEditing] = useState(!projection);
  const [removing, startRemove] = useTransition();
  const [error, setError] = useState<string>();

  function remove() {
    if (!confirm("Vorhersage mit allen Tipps und Punkten löschen?")) return;
    startRemove(async () => {
      const result = await deleteProjection(competitionId);
      setError(result.error);
    });
  }

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Vorhersage verwalten</h2>
          {projection && (
            <Button type="button" variant="outline" size="sm" aria-expanded={editing} onClick={() => setEditing(!editing)}>
              Einstellungen
            </Button>
          )}
        </div>
        {editing && (
          <div className="space-y-3">
            <ProjectionSettings competitionId={competitionId} projection={projection} />
            {projection && (
              <Button type="button" variant="destructive" size="sm" disabled={removing} onClick={remove}>
                Vorhersage löschen
              </Button>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        )}
        {projection && <PairingEditor competitionId={competitionId} pairs={pairs} participants={participants} rounds={rounds} />}
      </CardContent>
    </Card>
  );
}

function ProjectionSettings({ competitionId, projection }: Pick<Props, "competitionId" | "projection">) {
  const [roundCount, setRoundCount] = useState(projection?.roundCount ?? 3);
  const [roundConfig, setRoundConfig] = useState(projection?.roundConfig ?? defaultRoundConfig(roundCount));
  const [state, action, pending] = useActionState(async (prev: ProjectionActionState, data: FormData) => {
    const original = projection && toLocalDateTimeInput(projection.deadline);
    if (projection && data.get("deadline") === original) data.set("deadline", projection.deadline.toISOString());
    else normalizeLocalDateTime(data, "deadline");
    return upsertProjectionConfig(prev, data);
  }, {});
  const resized = !!projection && roundCount !== projection.roundCount;

  return (
    <form
      className="space-y-4"
      action={action}
      onSubmit={(event) => {
        if (resized && !confirm("Beim Ändern der Grösse werden alle Paarungen, Tipps und Ergebnisse der Vorhersage gelöscht. Fortfahren?")) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="competitionId" value={competitionId} />
      <input type="hidden" name="roundConfig" value={JSON.stringify(roundConfig)} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="projection-title">Titel</Label>
          <Input id="projection-title" name="title" defaultValue={projection ? projectionDisplayTitle(projection.title) : defaultProjectionTitle} maxLength={100} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="projection-deadline">Deadline</Label>
          <Input id="projection-deadline" name="deadline" type="datetime-local" defaultValue={projection && toLocalDateTimeInput(projection.deadline) || ""} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="projection-size">Spiele in der Startrunde</Label>
          <select
            id="projection-size"
            name="roundCount"
            className={selectClass}
            value={roundCount}
            onChange={(event) => {
              const count = Number(event.target.value);
              setRoundCount(count);
              setRoundConfig(count === projection?.roundCount ? projection.roundConfig : defaultRoundConfig(count));
            }}
          >
            {[3, 4, 5, 6].map((count) => <option key={count} value={count}>{slotCountForRound(count, 0)} Spiele</option>)}
          </select>
        </div>
      </div>
      <fieldset className="grid gap-2 sm:max-w-lg">
        <legend className="mb-2 text-sm font-medium">Runden und Punkte pro richtigem Sieger</legend>
        {roundConfig.map((round, index) => (
          <div key={round.roundIndex} className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
            <Input
              aria-label={`Name Runde ${index + 1}`}
              value={round.name}
              maxLength={80}
              onChange={(event) => setRoundConfig((prev) => prev.map((item, i) =>
                i === index ? { ...item, name: event.target.value } : item
              ))}
              required
            />
            <Input
              aria-label={`Punkte Runde ${index + 1}`}
              type="number" inputMode="numeric" min={0} max={100000} step={1}
              value={round.points}
              onChange={(event) => setRoundConfig((prev) => prev.map((item, i) =>
                i === index ? { ...item, points: Number(event.target.value) } : item
              ))}
              required
            />
          </div>
        ))}
      </fieldset>
      {resized && <p className="text-sm text-destructive">Eine neue Grösse setzt den Turnierbaum und alle Vorhersagen zurück.</p>}
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state.success && <p role="status" className="text-sm">Einstellungen gespeichert.</p>}
      <Button type="submit" size="sm" disabled={pending}>{projection ? "Einstellungen speichern" : "Vorhersage einrichten"}</Button>
    </form>
  );
}

function PairingEditor({ competitionId, pairs, participants, rounds }: Omit<Props, "projection">) {
  const [draft, setDraft] = useState(pairs);
  const [source, setSource] = useState("");
  const [state, setState] = useState<ProjectionActionState>({});
  const [pending, startTransition] = useTransition();

  function importRound() {
    const round = rounds.find((item) => item.id === source);
    if (!round) return;
    if (round.fixtures.length > draft.length) {
      setState({ error: "Diese Runde hat mehr Spiele als der Turnierbaum. Passe zuerst die Grösse an." });
      return;
    }
    setDraft(draft.map(({ slotIndex }) => ({
      slotIndex,
      homeParticipantId: round.fixtures[slotIndex]?.homeParticipantId ?? null,
      awayParticipantId: round.fixtures[slotIndex]?.awayParticipantId ?? null,
    })));
    setState({});
  }

  function move(index: number, offset: number) {
    const next = [...draft];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setDraft(next.map((pair, slotIndex) => ({ ...pair, slotIndex })));
    setState({});
  }

  return (
    <details className="space-y-3 rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">Turnierbaum festlegen</summary>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="projection-round-import">Runde für die Übernahme</Label>
          <select id="projection-round-import" className={selectClass} value={source} onChange={(event) => setSource(event.target.value)}>
            <option value="">– Runde wählen –</option>
            {rounds.map((round) => <option key={round.id} value={round.id}>{round.name} ({round.fixtures.length} Spiele)</option>)}
          </select>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={!source || pending} onClick={importRound}>Aus Spielen übernehmen</Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Je zwei benachbarte Spiele führen ins nächste Spiel. Änderungen können ungültige Tipps und Ergebnisse entfernen.
      </p>
      <div className="max-h-[28rem] space-y-2 overflow-y-auto">
        {draft.map((pair, index) => (
          <div key={index} className="grid gap-2 rounded-md border p-2 sm:grid-cols-[8rem_1fr_1fr_auto] sm:items-center">
            <p className="text-xs text-muted-foreground">Spiel {index + 1} → Spiel {Math.floor(index / 2) + 1}</p>
            {(["homeParticipantId", "awayParticipantId"] as const).map((side) => (
              <select
                key={side}
                aria-label={`${side === "homeParticipantId" ? "Heim" : "Gast"} Spiel ${index + 1}`}
                className={selectClass}
                value={pair[side] ?? ""}
                disabled={pending}
                onChange={(event) => {
                  setDraft(draft.map((row, i) => i === index ? { ...row, [side]: event.target.value || null } : row));
                  setState({});
                }}
              >
                <option value="">– {side === "homeParticipantId" ? "Heim" : "Gast"} –</option>
                {participants.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
              </select>
            ))}
            <div className="flex gap-1">
              <Button type="button" size="xs" variant="outline" aria-label={`Spiel ${index + 1} nach oben`} disabled={pending || index === 0} onClick={() => move(index, -1)}>↑</Button>
              <Button type="button" size="xs" variant="outline" aria-label={`Spiel ${index + 1} nach unten`} disabled={pending || index === draft.length - 1} onClick={() => move(index, 1)}>↓</Button>
            </div>
          </div>
        ))}
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state.success && <p role="status" className="text-sm">Paarungen gespeichert.{state.pruned ? ` ${state.pruned} ungültige Tipps entfernt.` : ""}</p>}
      <Button type="button" size="sm" disabled={pending} onClick={() =>
        startTransition(async () => setState(await saveProjectionTree(competitionId, draft)))
      }>Paarungen speichern</Button>
    </details>
  );
}
