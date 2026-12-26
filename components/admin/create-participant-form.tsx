"use client";

import { startTransition, useActionState, useId, useState } from "react";
import type { Participant, ParticipantType } from "@prisma/client";
import { createParticipant, type ParticipantState } from "@/app/actions/participants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const typeOptions: Record<ParticipantType, string> = {
  PLAYER: "Spieler",
  COUNTRY: "Land",
  TEAM: "Team / Verein",
};

type Field = "name" | "shortName" | "firstName" | "lastName" | "nickname" | "country" | "worldRank" | "imageUrl";

export function ParticipantFields({
  participant,
  defaultType = "TEAM",
  fixedType = false,
  errors,
}: {
  participant?: Pick<Participant, Field | "type">;
  defaultType?: ParticipantType;
  fixedType?: boolean;
  errors?: NonNullable<ParticipantState>["errors"];
}) {
  const prefix = useId();
  const [type, setType] = useState(participant?.type ?? defaultType);

  function field(name: Field, label: string) {
    const id = `${prefix}-${name}`;
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          name={name}
          type={name === "worldRank" ? "number" : name === "imageUrl" ? "url" : "text"}
          inputMode={name === "worldRank" ? "numeric" : undefined}
          min={name === "worldRank" ? 1 : undefined}
          required={name === "name"}
          defaultValue={participant?.[name] ?? ""}
        />
        {errors?.[name] && <p className="text-xs text-destructive">{errors[name][0]}</p>}
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fixedType ? (
        <input type="hidden" name="type" value={type} />
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={`${prefix}-type`}>Typ</Label>
          <select
            id={`${prefix}-type`}
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value as ParticipantType)}
            className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-1.5 text-base shadow-sm focus:outline-none focus:ring-1 focus:ring-ring md:min-h-0 md:text-sm"
          >
            {Object.entries(typeOptions).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          {errors?.type && <p className="text-xs text-destructive">{errors.type[0]}</p>}
        </div>
      )}
      {field("name", "Anzeigename *")}
      {field("shortName", "Kurzname")}
      {(participant || type === "PLAYER") && (
        <>
          {field("firstName", "Vorname")}
          {field("lastName", "Nachname")}
          {field("nickname", "Spitzname")}
          {field("worldRank", "Weltrangliste")}
        </>
      )}
      {(participant || type !== "COUNTRY") && field("country", type === "TEAM" ? "Liga / Land" : "Land")}
      {field("imageUrl", type === "COUNTRY" ? "Flaggen-URL" : "Bild-URL")}
    </div>
  );
}

export function CreateParticipantForm({ defaultType, competitionId }: {
  defaultType?: ParticipantType;
  competitionId?: string;
}) {
  const [resetKey, setResetKey] = useState(0);
  const [state, action, pending] = useActionState(async (prev: ParticipantState, data: FormData) => {
    const result = await createParticipant(prev, data);
    if (result?.success) setResetKey((key) => key + 1);
    return result;
  }, undefined);

  const form = (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {competitionId && <input type="hidden" name="competitionId" value={competitionId} />}
      <ParticipantFields key={resetKey} defaultType={defaultType} fixedType={!!competitionId} errors={state?.errors} />
      {(state?.error || state?.errors?.competitionId) && (
        <p role="alert" className="text-sm text-destructive">{state.error ?? "Ungültiger Wettbewerb."}</p>
      )}
      {state?.success && <p role="status" className="text-sm">Eintrag wurde erstellt.</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Wird erstellt…" : "Eintrag erstellen"}
      </Button>
    </form>
  );

  if (competitionId) return form;

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="text-base">Neuer Eintrag</CardTitle>
      </CardHeader>
      <CardContent>{form}</CardContent>
    </Card>
  );
}
