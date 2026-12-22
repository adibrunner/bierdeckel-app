"use client";

import { startTransition, useActionState, useId, useRef } from "react";
import { addFixture, type AddFixtureState } from "@/app/actions/competitions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface FixtureParticipant {
  id: string;
  name: string;
}

export interface FixtureRound {
  id: string;
  name: string;
}

export function normalizeFixtureTime(data: FormData) {
  const value = data.get("startsAt");
  if (typeof value !== "string") return;
  const startsAt = new Date(value);
  if (Number.isFinite(startsAt.getTime())) data.set("startsAt", startsAt.toISOString());
}

export function FixtureFields({ participants, rounds, defaults, errors }: {
  participants: FixtureParticipant[];
  rounds: FixtureRound[];
  defaults?: {
    home: FixtureParticipant;
    away: FixtureParticipant;
    roundId: string | null;
    startsAt: string;
  };
  errors?: NonNullable<AddFixtureState>["errors"];
}) {
  const prefix = useId();

  return (
    <div className={defaults ? "grid gap-3" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
      {(["home", "away"] as const).map((side) => {
        const name = `${side}ParticipantId`;
        const current = defaults?.[side];
        return (
          <div key={side} className="space-y-1">
            <Label htmlFor={`${prefix}-${side}`} className="text-xs">{side === "home" ? "Heim" : "Gast"}</Label>
            <select
              id={`${prefix}-${side}`}
              name={name}
              defaultValue={current?.id ?? ""}
              required
              className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">– Auswählen –</option>
              {current && !participants.some((p) => p.id === current.id) && (
                <option value={current.id}>{current.name}</option>
              )}
              {participants.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            {errors?.[name] && <p className="text-xs text-destructive">{errors[name][0]}</p>}
          </div>
        );
      })}
      <div className="space-y-1">
        <Label htmlFor={`${prefix}-round`} className="text-xs">Runde (optional)</Label>
        <select
          id={`${prefix}-round`}
          name="roundId"
          defaultValue={defaults?.roundId ?? ""}
          className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
        >
          <option value="">– Keine –</option>
          {rounds.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${prefix}-startsAt`} className="text-xs">Anstoß</Label>
        <Input id={`${prefix}-startsAt`} name="startsAt" type="datetime-local" defaultValue={defaults?.startsAt} required />
        {errors?.startsAt && <p className="text-xs text-destructive">{errors.startsAt[0]}</p>}
      </div>
    </div>
  );
}

export function AddFixtureForm({ competitionId, participants, rounds }: {
  competitionId: string;
  participants: FixtureParticipant[];
  rounds: FixtureRound[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: AddFixtureState, data: FormData) => {
    const result = await addFixture(prev, data);
    if (result?.success) formRef.current?.reset();
    return result;
  }, undefined);

  if (participants.length < 2) {
    return (
      <p className="text-sm text-muted-foreground">
        Lege oben mindestens zwei Einträge des gewählten Teilnehmertyps an, um ein Spiel hinzuzufügen.
      </p>
    );
  }

  return (
    <form
      ref={formRef}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        normalizeFixtureTime(data);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="competitionId" value={competitionId} />
      <FixtureFields participants={participants} rounds={rounds} errors={state?.errors} />
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} size="sm">
        {pending ? "Wird hinzugefügt…" : "Hinzufügen"}
      </Button>
    </form>
  );
}
