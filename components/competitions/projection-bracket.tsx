"use client";

import { useRef, useState, useTransition } from "react";
import { Lock, Trophy } from "lucide-react";
import { saveProjectionPicks, setSlotActualWinner, syncProjectionFromFixtures, type ProjectionActionState } from "@/app/actions/projections";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  cascadeClearDownstream, getEliminatedParticipantIds, getEntrantsForSlot, pruneInvalidPicks, slotCountForRound,
  slotKey, type BracketSlot, type PicksByCoord, type ProjectionRound,
} from "@/lib/projection";
import { cn } from "@/lib/utils";

export interface SubmittedProjection {
  userId: string;
  name: string;
  points: number;
  picks: PicksByCoord;
  scored: Record<string, number | null>;
}

interface Props {
  competitionId: string;
  roundConfig: ProjectionRound[];
  slots: BracketSlot[];
  participants: Record<string, string>;
  own: SubmittedProjection | undefined;
  submitted: SubmittedProjection[];
  isAdmin: boolean;
  locked: boolean;
}

type View = { kind: "own" | "actual" | "admin" } | { kind: "other"; userId: string };

export function ProjectionBracket({ competitionId, roundConfig, slots, participants, own, submitted, isAdmin, locked }: Props) {
  const [view, setView] = useState<View>({ kind: locked ? "actual" : "own" });
  const [draft, setDraft] = useState<PicksByCoord>(own?.picks ?? {});
  const [state, setState] = useState<ProjectionActionState>({});
  const [pending, startTransition] = useTransition();
  const [fullTree, setFullTree] = useState(false);
  const [activeRound, setActiveRound] = useState(0);
  const mobileRounds = useRef<HTMLDivElement>(null);
  const roundCount = roundConfig.length;
  const round0 = slots.filter((slot) => slot.roundIndex === 0);
  const ready = round0.every((slot) => slot.homeParticipantId && slot.awayParticipantId);
  const validDraft = pruneInvalidPicks(roundCount, round0, draft);
  const betting = view.kind === "own" && !locked;
  const actualView = view.kind === "actual" || view.kind === "admin";
  const displayed = view.kind === "other" ? submitted.find((item) => item.userId === view.userId) : own;
  const actual = Object.fromEntries(slots.flatMap((slot) =>
    slot.actualWinnerId ? [[slotKey(slot.roundIndex, slot.slotIndex), slot.actualWinnerId]] : []
  ));
  const winners = actualView ? actual : betting ? validDraft : displayed?.picks ?? {};
  const eliminated = getEliminatedParticipantIds(roundCount, slots);
  const championKey = slotKey(roundCount - 1, 0);
  const championId = winners[championKey];
  const name = (id: string | null | undefined) => id ? participants[id] ?? "Unbekannt" : "Noch offen";
  const startingSlots = slotCountForRound(roundCount, 0);
  const grid = { gridTemplateRows: `repeat(${startingSlots}, 8rem)` };

  function changeView(next: View) {
    setView(next);
    setState({});
  }

  function choose(roundIndex: number, slotIndex: number, entrant: string) {
    const key = slotKey(roundIndex, slotIndex);
    const previous = validDraft[key];
    const next = cascadeClearDownstream(validDraft, roundCount, roundIndex, slotIndex, previous);
    if (previous === entrant) delete next[key];
    else next[key] = entrant;
    setDraft(next);
    setState({});
  }

  function run(action: () => Promise<ProjectionActionState>) {
    setState({});
    startTransition(async () => {
      try {
        setState(await action());
      } catch {
        setState({ error: "Änderung konnte nicht gespeichert werden. Bitte versuche es erneut." });
      }
    });
  }

  const progress = `${Object.keys(validDraft).length} / ${slots.length} Spiele getippt`;
  const save = () => run(() => saveProjectionPicks(competitionId, validDraft));
  const feedback = <>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    {state.success && <p role="status" className="text-sm">{view.kind === "admin" ? "Ergebnisse aktualisiert." : "Vorhersage gespeichert."}</p>}
  </>;

  function renderSlot(slot: BracketSlot, mobile = false) {
    const { roundIndex, slotIndex } = slot;
    const coordinate = slotKey(roundIndex, slotIndex);
    const picked = winners[coordinate];
    const entrants = getEntrantsForSlot(roundIndex, slotIndex, round0, winners);
    const hit = !actualView && !!picked && slot.actualWinnerId === picked;
    const miss = !actualView && !!picked && !!slot.actualWinnerId && !hit;
    const dead = !actualView && !!picked && !slot.actualWinnerId && eliminated.has(picked);
    const scored = displayed?.scored[coordinate];
    return (
      <div key={slot.id} data-projection-slot={coordinate} className={cn(
        "relative w-full space-y-1 rounded-lg border bg-card p-2",
        hit && "border-green-500/60", miss && "border-red-500/50", dead && "border-amber-500/60",
      )}>
        <div className="flex min-h-4 flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
          <span>Spiel {slotIndex + 1}</span>
          {hit && scored != null && <span className="font-medium text-green-700 dark:text-green-400">+{scored} Pkt.</span>}
          {miss && <span>Falsch</span>}
          {dead && <span className="text-amber-700 dark:text-amber-400">Ausgeschieden</span>}
          {actualView && slot.manualOverride && <span>Manuell</span>}
        </div>
        {mobile && roundIndex > 0 && <p className="text-xs text-muted-foreground">Spiel {slotIndex * 2 + 1} vs. Spiel {slotIndex * 2 + 2}</p>}
        {entrants.map((entrant, side) => {
          const selected = !!entrant && entrant === picked;
          const rowClass = cn("w-full justify-start px-2 text-left text-xs",
            mobile ? "h-auto min-h-11 whitespace-normal text-sm [overflow-wrap:anywhere]" : "truncate",
            selected && "font-semibold", selected && dead && "line-through");
          if (entrant && ((betting && ready) || view.kind === "admin")) {
            return (
              <Button key={side} type="button" size="xs" variant={selected ? "secondary" : "ghost"}
                className={rowClass} disabled={pending} aria-pressed={selected}
                onClick={() => {
                  if (betting) choose(roundIndex, slotIndex, entrant);
                  else run(() => setSlotActualWinner(competitionId, slot.id, entrant));
                }}>
                {name(entrant)}
              </Button>
            );
          }
          return <p key={side} className={cn(rowClass, "min-h-6 py-1", selected && "rounded bg-secondary", !entrant && "text-muted-foreground")}>{name(entrant)}</p>;
        })}
        {actualView && picked && !entrants.includes(picked) && <p className="truncate text-xs font-medium">Sieger: {name(picked)}</p>}
        {view.kind === "admin" && slot.actualWinnerId && (
          <Button type="button" size="xs" variant="ghost" className={mobile ? "min-h-11" : undefined} disabled={pending}
            onClick={() => run(() => setSlotActualWinner(competitionId, slot.id, null))}>Sieger zurücksetzen</Button>
        )}
      </div>
    );
  }

  function renderChampion() {
    return (
      <div className="w-full rounded-lg border bg-card p-3">
        <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
          <Trophy className="size-4" /> {actualView ? "Turniersieger" : "Getippter Sieger"}
          {locked && <Lock className="ml-auto size-3" />}
        </div>
        <p data-projection-champion className="text-sm font-semibold [overflow-wrap:anywhere]">{name(championId)}</p>
      </div>
    );
  }

  return (
    <section className="min-w-0 space-y-4" aria-label="Turnierbaum">
      <div className="flex flex-wrap items-center gap-2">
        {locked && (
          <>
            <Button type="button" variant={view.kind === "actual" ? "default" : "outline"} size="sm" onClick={() => changeView({ kind: "actual" })}>
              Echter Turnierbaum
            </Button>
            <Button type="button" variant={view.kind === "own" ? "default" : "outline"} size="sm" onClick={() => changeView({ kind: "own" })}>
              Eigene Vorhersage
            </Button>
          </>
        )}
        {isAdmin && (
          <Button type="button" variant={view.kind === "admin" ? "default" : "outline"} size="sm"
            onClick={() => changeView({ kind: view.kind === "admin" ? locked ? "actual" : "own" : "admin" })}
          >
            Admin Ergebnisse
          </Button>
        )}
        {betting && (
          <div className="hidden items-center gap-2 md:flex">
            <p className="text-sm text-muted-foreground">{progress}</p>
            <Button type="button" size="sm" disabled={pending || !ready} onClick={save}>
              Vorhersage speichern
            </Button>
          </div>
        )}
        {view.kind === "admin" && (
          <>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => syncProjectionFromFixtures(competitionId))}>
              Aus Spielen synchronisieren
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => {
              if (confirm("Manuell gesetzte Sieger mit passenden Spielergebnissen überschreiben?")) {
                run(() => syncProjectionFromFixtures(competitionId, true));
              }
            }}>
              Manuelle Sieger überschreiben
            </Button>
          </>
        )}
      </div>
      {locked && submitted.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Abgegebene Vorhersagen">
          {submitted.map((item) => (
            <Button
              key={item.userId}
              type="button" variant="outline" size="sm"
              className="h-auto min-w-0 whitespace-normal py-1 [overflow-wrap:anywhere]"
              aria-pressed={view.kind === "other" && view.userId === item.userId}
              onClick={() => changeView({ kind: "other", userId: item.userId })}
            >
              {item.name} · {item.points} Pkt. · {name(item.picks[championKey])}
            </Button>
          ))}
        </div>
      )}
      {!ready && <p className="text-sm text-muted-foreground">Die Paarungen der Startrunde sind noch nicht vollständig.</p>}
      {locked && !actualView && !displayed && <p className="text-sm text-muted-foreground">Keine Vorhersage abgegeben.</p>}
      <div className={cn("empty:hidden", betting && "hidden md:block")}>{feedback}</div>
      <Button type="button" variant="outline" size="sm" className="min-h-11 md:hidden" aria-pressed={fullTree}
        onClick={() => setFullTree(!fullTree)}>{fullTree ? "Rundenansicht" : "Kompletter Baum"}</Button>

      {!fullTree && (
        <div ref={mobileRounds} className="min-w-0 space-y-3 md:hidden">
          <div className="flex max-w-full gap-2 overflow-x-auto pb-1" role="group" aria-label="Runden auswählen">
            {[...roundConfig.map(({ name, roundIndex }) => ({ name, roundIndex })), { name: "Champion", roundIndex: roundCount }]
              .map(({ name, roundIndex }) => {
                const roundSlots = slots.filter((slot) => slot.roundIndex === roundIndex);
                const count = roundSlots.filter((slot) => winners[slotKey(roundIndex, slot.slotIndex)]).length;
                return <Button key={roundIndex} type="button" size="sm" className="min-h-11 shrink-0 rounded-full"
                  variant={activeRound === roundIndex ? "default" : "outline"} aria-pressed={activeRound === roundIndex}
                  onClick={() => setActiveRound(roundIndex)}>
                  {name}{roundSlots.length > 0 && <span>{count}/{roundSlots.length}</span>}
                </Button>;
              })}
          </div>
          {activeRound === roundCount ? renderChampion() : (
            <>
              <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                {roundConfig[activeRound].name} <Badge variant="secondary">+{roundConfig[activeRound].points} Pkt.</Badge>
              </h2>
              {slots.filter((slot) => slot.roundIndex === activeRound).map((slot) => renderSlot(slot, true))}
              <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => {
                setActiveRound(activeRound + 1);
                mobileRounds.current?.scrollIntoView({ block: "start" });
              }}>Nächste Runde →</Button>
            </>
          )}
        </div>
      )}

      <div className={cn("max-w-full overflow-x-auto pb-3", !fullTree && "hidden md:block")} tabIndex={0} role="region" aria-label="Runden im Turnierbaum">
        <div className="flex w-max gap-8 px-1">
          {roundConfig.map((round) => (
            <div key={round.roundIndex} className="w-48 shrink-0 sm:w-52">
              <h2 className="flex h-10 items-center gap-1.5 text-sm font-semibold">
                {round.name} <Badge variant="secondary">+{round.points} Pkt.</Badge>
              </h2>
              <div className="grid" style={grid}>
                {slots.filter((slot) => slot.roundIndex === round.roundIndex).map((slot) => {
                  const { roundIndex, slotIndex } = slot;
                  // Input slots draw to the midpoint shared by the two siblings in the next column.
                  const connector = roundIndex === roundCount - 1
                    ? "top-1/2 border-t"
                    : slotIndex % 2 === 0 ? "top-1/2 bottom-0 rounded-tr-md border-r border-t"
                      : "top-0 bottom-1/2 rounded-br-md border-b border-r";
                  return (
                    <div key={slot.id} className="relative flex items-center" style={{ gridRow: `span ${2 ** roundIndex}` }}>
                      <div aria-hidden className={cn("pointer-events-none absolute left-full w-4 border-border", connector)} />
                      {roundIndex > 0 && <div aria-hidden className="pointer-events-none absolute top-1/2 right-full w-4 border-t" />}
                      {renderSlot(slot)}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="w-48 shrink-0">
            <h2 className="flex h-10 items-center text-sm font-semibold">Champion</h2>
            <div className="grid" style={grid}>
              <div className="relative flex items-center" style={{ gridRow: `span ${startingSlots}` }}>
                <div aria-hidden className="pointer-events-none absolute top-1/2 right-full w-4 border-t" />
                {renderChampion()}
              </div>
            </div>
          </div>
        </div>
      </div>
      {betting && (
        <div className="sticky bottom-0 z-10 space-y-2 rounded-t-lg border bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-sm md:hidden">
          <p className="text-sm text-muted-foreground">{progress}</p>
          {feedback}
          <Button type="button" className="min-h-11 w-full" disabled={pending || !ready} onClick={save}>
            {pending ? "Speichert…" : "Vorhersage speichern"}
          </Button>
        </div>
      )}
    </section>
  );
}
