"use client";

import { useActionState } from "react";
import type { ParticipantType } from "@prisma/client";
import Link from "next/link";
import { addCompetitionParticipant } from "@/app/actions/participants";
import { CreateParticipantForm } from "@/components/admin/create-participant-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { participantTypeLabels } from "@/lib/competition-participants";

const createLabels: Record<ParticipantType, string> = {
  PLAYER: "Neuen Spieler anlegen",
  TEAM: "Neues Team anlegen",
  COUNTRY: "Neues Land anlegen",
};

export function InlineCreateParticipant({ competitionId, participantType, availableParticipants }: {
  competitionId: string;
  participantType: ParticipantType;
  availableParticipants: { id: string; name: string; type: ParticipantType }[];
}) {
  const [state, action, pending] = useActionState(addCompetitionParticipant, undefined);

  return (
    <div className="space-y-2">
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-medium">{createLabels[participantType]}</summary>
        <div className="mt-3">
          <CreateParticipantForm key={participantType} defaultType={participantType} competitionId={competitionId} />
        </div>
      </details>
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-medium">Vorhandenen Eintrag dem Wettbewerb zuordnen</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          Einträge aus bereits angesetzten Spielen stehen automatisch für Spezialtipps zur Auswahl.
        </p>
        <form action={action} className="mt-3 space-y-2">
          <input type="hidden" name="competitionId" value={competitionId} />
          <Label htmlFor="existing-competition-participant">Spieler, Team oder Land</Label>
          <select
            id="existing-competition-participant"
            name="participantId"
            required
            disabled={!availableParticipants.length}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="">{availableParticipants.length ? "– Eintrag auswählen –" : "Keine weiteren Einträge vorhanden"}</option>
            {(Object.keys(participantTypeLabels) as ParticipantType[]).map((type) => {
              const choices = availableParticipants.filter((entry) => entry.type === type);
              return choices.length > 0 && (
                <optgroup key={type} label={participantTypeLabels[type]}>
                  {choices.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </optgroup>
              );
            })}
          </select>
          {state?.error && <p role="alert" className="text-xs text-destructive">{state.error}</p>}
          {state?.success && <p role="status" className="text-xs">Eintrag wurde zugeordnet.</p>}
          <Button type="submit" size="sm" disabled={pending || !availableParticipants.length}>Zuordnen</Button>
        </form>
      </details>
      <Link href="/admin/participants" className="text-sm text-muted-foreground underline hover:text-foreground">
        Alle Spieler &amp; Teams verwalten
      </Link>
    </div>
  );
}
