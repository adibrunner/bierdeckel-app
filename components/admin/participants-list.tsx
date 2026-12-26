"use client";

import { Fragment, startTransition, useActionState, useState } from "react";
import type { Participant, ParticipantType } from "@prisma/client";
import { updateParticipant, type ParticipantState } from "@/app/actions/participants";
import { ParticipantActions } from "@/components/admin/participant-actions";
import { ParticipantFields } from "@/components/admin/create-participant-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const filters = [
  { type: "ALL", label: "Alle" },
  { type: "PLAYER", label: "Spieler" },
  { type: "TEAM", label: "Teams" },
  { type: "COUNTRY", label: "Länder" },
] as const;

const typeLabels: Record<ParticipantType, string> = {
  PLAYER: "Spieler",
  TEAM: "Team",
  COUNTRY: "Land",
};

export function ParticipantsList({ participants }: { participants: Participant[] }) {
  const [type, setType] = useState<ParticipantType | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const query = search.trim().toLocaleLowerCase("de");
  const filtered = participants.filter((p) =>
    (type === "ALL" || p.type === type) &&
    (!query || [p.name, p.shortName, p.firstName, p.lastName, p.nickname, p.country].some(
      (value) => value?.toLocaleLowerCase("de").includes(query)
    ))
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{filtered.length} {filtered.length === 1 ? "Eintrag" : "Einträge"}</CardTitle>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {filters.map((filter) => (
            <Button
              key={filter.type}
              variant={filter.type === type ? "default" : "outline"}
              size="sm"
              className="max-md:min-h-11"
              aria-pressed={filter.type === type}
              onClick={() => setType(filter.type)}
            >
              {filter.label}
            </Button>
          ))}
          <Input
            type="search"
            aria-label="Einträge suchen"
            placeholder="Einträge suchen…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sm:ml-auto sm:max-w-60"
          />
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {filtered.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">
            {participants.length ? "Keine passenden Einträge gefunden." : "Noch keine Einträge angelegt."}
          </p>
        ) : (
          <>
          <div className="divide-y md:hidden">
            {filtered.map((p) => (
              <article key={p.id} className="space-y-2 px-4 py-3 [overflow-wrap:anywhere]">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 font-medium">{p.name}</p>
                  <Badge variant="outline">{typeLabels[p.type]}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {[p.shortName, p.nickname ?? p.country, p.worldRank != null ? `Ranking: ${p.worldRank}` : null].filter(Boolean).join(" · ")}
                </p>
                <div className="flex flex-wrap items-center gap-1 [&_button]:min-h-11">
                  <Button variant="ghost" size="sm" aria-expanded={editingId === p.id}
                    onClick={() => setEditingId(editingId === p.id ? null : p.id)}>Bearbeiten</Button>
                  <ParticipantActions participantId={p.id} participantName={p.name} />
                </div>
                {editingId === p.id && <EditParticipantForm participant={p} onClose={() => setEditingId(null)} />}
              </article>
            ))}
          </div>
          <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Typ</TableHead>
                <TableHead>Kurzname</TableHead>
                <TableHead>Land / Spitzname</TableHead>
                <TableHead>Ranking</TableHead>
                <TableHead>Aktionen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => (
                <Fragment key={p.id}>
                  <TableRow>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell><Badge variant="outline">{typeLabels[p.type]}</Badge></TableCell>
                    <TableCell className="text-muted-foreground">{p.shortName ?? "–"}</TableCell>
                    <TableCell className="text-muted-foreground">{p.nickname ?? p.country ?? "–"}</TableCell>
                    <TableCell className="text-muted-foreground">{p.worldRank ?? "–"}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={editingId === p.id}
                          onClick={() => setEditingId(editingId === p.id ? null : p.id)}
                        >
                          Bearbeiten
                        </Button>
                        <ParticipantActions participantId={p.id} participantName={p.name} />
                      </div>
                    </TableCell>
                  </TableRow>
                  {editingId === p.id && (
                    <TableRow>
                      <TableCell colSpan={6} className="whitespace-normal">
                        <EditParticipantForm participant={p} onClose={() => setEditingId(null)} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function EditParticipantForm({ participant, onClose }: { participant: Participant; onClose: () => void }) {
  const [state, action, pending] = useActionState(async (prev: ParticipantState, data: FormData) => {
    const result = await updateParticipant(prev, data);
    if (result?.success) onClose();
    return result;
  }, undefined);

  return (
    <form
      className="max-w-2xl space-y-3 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="id" value={participant.id} />
      <ParticipantFields participant={participant} errors={state?.errors} />
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={pending}>Speichern</Button>
        <Button size="sm" type="button" variant="ghost" onClick={onClose}>Abbrechen</Button>
      </div>
    </form>
  );
}
