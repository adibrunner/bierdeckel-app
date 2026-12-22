import type { ParticipantType } from "@prisma/client";
import Link from "next/link";
import { CreateParticipantForm } from "@/components/admin/create-participant-form";

const createLabels: Record<ParticipantType, string> = {
  PLAYER: "Neuen Spieler anlegen",
  TEAM: "Neues Team anlegen",
  COUNTRY: "Neues Land anlegen",
};

export function InlineCreateParticipant({ competitionId, participantType }: {
  competitionId: string;
  participantType: ParticipantType;
}) {
  return (
    <div className="space-y-2">
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-medium">{createLabels[participantType]}</summary>
        <div className="mt-3">
          <CreateParticipantForm key={participantType} defaultType={participantType} competitionId={competitionId} />
        </div>
      </details>
      <Link href="/admin/participants" className="text-sm text-muted-foreground underline hover:text-foreground">
        Alle Spieler &amp; Teams verwalten
      </Link>
    </div>
  );
}
