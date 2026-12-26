"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import type { MatchFormat } from "@prisma/client";
import { deleteFixture, updateFixture, type AddFixtureState } from "@/app/actions/competitions";
import { normalizeLocalDateTime, toLocalDateTimeInput } from "@/lib/competition-time";
import {
  FixtureFields,
  type FixtureParticipant,
  type FixtureRound,
} from "@/components/competitions/add-fixture-form";
import { EnterResultForm } from "@/components/competitions/enter-result-form";
import { Button } from "@/components/ui/button";

interface Props {
  competitionId: string;
  fixture: {
    id: string;
    startsAt: Date;
    roundId: string | null;
    home: FixtureParticipant;
    away: FixtureParticipant;
  };
  participants: FixtureParticipant[];
  rounds: FixtureRound[];
  matchFormat: MatchFormat;
  setsToWin: number | null;
  result: { home: number; away: number } | null;
}

export function FixtureActions({ competitionId, fixture, participants, rounds, matchFormat, setsToWin, result }: Props) {
  const [panel, setPanel] = useState<"fixture" | "result" | null>(null);
  const [deleting, startDelete] = useTransition();
  const [error, setError] = useState<string>();

  function handleDelete() {
    if (!confirm("Spiel wirklich löschen? Alle Tipps und Punkte für dieses Spiel gehen verloren.")) return;
    setError(undefined);
    startDelete(async () => {
      const result = await deleteFixture(fixture.id, competitionId);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1 max-md:[&>button]:min-h-11">
        <Button
          size="sm"
          variant="outline"
          aria-expanded={panel === "fixture"}
          onClick={() => setPanel(panel === "fixture" ? null : "fixture")}
          disabled={deleting}
        >
          Spiel bearbeiten
        </Button>
        {result && (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={panel === "result"}
            onClick={() => setPanel(panel === "result" ? null : "result")}
            disabled={deleting}
          >
            Ergebnis ändern
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={handleDelete} disabled={deleting} className="text-destructive">
          {deleting ? "Wird gelöscht…" : "Löschen"}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {panel === "fixture" && (
        <EditFixtureForm
          competitionId={competitionId}
          fixture={fixture}
          participants={participants}
          rounds={rounds}
          hasResult={!!result}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === "result" && result && (
        <EnterResultForm
          fixtureId={fixture.id}
          matchFormat={matchFormat}
          setsToWin={setsToWin}
          homeName={fixture.home.name}
          awayName={fixture.away.name}
          existingHome={result.home}
          existingAway={result.away}
          onSaved={() => setPanel(null)}
        />
      )}
    </div>
  );
}

function EditFixtureForm({ competitionId, fixture, participants, rounds, hasResult, onClose }: Pick<Props,
  "competitionId" | "fixture" | "participants" | "rounds"
> & { hasResult: boolean; onClose: () => void }) {
  const startsAt = fixture.startsAt;
  const localTime = toLocalDateTimeInput(startsAt);
  const [state, action, pending] = useActionState(async (prev: AddFixtureState, data: FormData) => {
    const result = await updateFixture(prev, data);
    if (result?.success) onClose();
    return result;
  }, undefined);

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (data.get("startsAt") === localTime) data.set("startsAt", startsAt.toISOString());
        else normalizeLocalDateTime(data, "startsAt");
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="id" value={fixture.id} />
      <input type="hidden" name="competitionId" value={competitionId} />
      <FixtureFields
        participants={participants}
        rounds={rounds}
        defaults={{ ...fixture, startsAt: localTime }}
        errors={state?.errors}
      />
      {hasResult && (
        <p className="text-xs text-muted-foreground">
          Speichere nach einem Rundenwechsel das Ergebnis erneut, um die Punkte neu zu berechnen.
        </p>
      )}
      {state?.error && <p role="alert" className="text-xs text-destructive">{state.error}</p>}
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={pending}>Speichern</Button>
        <Button size="sm" type="button" variant="ghost" onClick={onClose}>Abbrechen</Button>
      </div>
    </form>
  );
}
