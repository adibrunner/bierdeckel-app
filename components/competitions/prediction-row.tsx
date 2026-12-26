"use client";

import { useEffect, useId, useRef, useState } from "react";
import { submitPrediction } from "@/app/actions/competitions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface Props {
  fixtureId: string;
  matchFormat: "SCORE" | "SETS" | "WINNER_ONLY";
  setsToWin?: number | null;
  homeName: string;
  awayName: string;
  existingHome?: number;
  existingAway?: number;
  existingWinner?: string;
  locked: boolean;
}

type Score = { home: number; away: number };
type Draft = { home: string; away: string };
type Status = { kind: "idle" | "saving" | "saved" } | { kind: "error"; message: string };

function sameScore(a: Score | null, b: Score | null) {
  return a !== null && b !== null && a.home === b.home && a.away === b.away;
}

function validate({ home, away }: Draft, setsToWin?: number | null): { score: Score | null; error?: string } {
  if (!home || !away) return { score: null };
  const h = Number(home);
  const a = Number(away);
  if (!/^\d+$/.test(home) || !/^\d+$/.test(away) || !Number.isSafeInteger(h) || !Number.isSafeInteger(a)) {
    return { score: null, error: "Bitte ganze Zahlen ab 0 eingeben." };
  }
  if (setsToWin && (Math.max(h, a) !== setsToWin || h === a)) {
    return { score: null, error: `Eine Seite muss genau ${setsToWin} Sets gewinnen.` };
  }
  return { score: { home: h, away: a } };
}

export function PredictionRow(props: Props) {
  const { locked, matchFormat, existingHome, existingAway, existingWinner, homeName, awayName } = props;
  const existing = existingHome !== undefined && existingAway !== undefined ? { home: existingHome, away: existingAway } : null;
  const winner = existingWinner ?? (existing ? existing.home > existing.away ? "home" : "away" : undefined);
  if (locked) {
    const tip = matchFormat === "WINNER_ONLY" ? winner && (winner === "home" ? homeName : awayName)
      : existing && `${existing.home} : ${existing.away}`;
    return <span className={tip ? "text-sm font-medium" : "text-xs text-muted-foreground"}>{tip || "Kein Tipp"}</span>;
  }
  return <PredictionEditor {...props} initial={matchFormat === "WINNER_ONLY" && winner
    ? { home: Number(winner === "home"), away: Number(winner === "away") } : existing} />;
}

function PredictionEditor({ fixtureId, matchFormat, setsToWin, homeName, awayName, initial }: Props & { initial: Score | null }) {
  const [draft, setDraft] = useState<Draft>({ home: initial?.home.toString() ?? "", away: initial?.away.toString() ?? "" });
  const [status, setStatus] = useState<Status>({ kind: initial ? "saved" : "idle" });
  const [blurred, setBlurred] = useState(false);
  const draftRef = useRef(draft);
  const persisted = useRef(initial);
  const desired = useRef<Score | null>(initial);
  const queued = useRef<Score | null>(null);
  const inFlight = useRef<Score | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const active = useRef(true);
  const statusId = useId();
  const target = matchFormat === "SETS" ? setsToWin : undefined;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      queued.current = null;
      clearTimeout(timer.current);
    };
  }, []);

  async function flush() {
    if (inFlight.current) return;
    while (active.current && queued.current) {
      const score = queued.current;
      queued.current = null;
      if (sameScore(persisted.current, score)) {
        if (sameScore(desired.current, score)) setStatus({ kind: "saved" });
        continue;
      }
      inFlight.current = score;
      let error: string | undefined;
      try {
        error = (await submitPrediction(fixtureId, score.home, score.away)).error;
      } catch {
        error = "Tipp konnte nicht gespeichert werden.";
      } finally {
        inFlight.current = null;
      }
      persisted.current = error ? null : score;
      if (active.current && sameScore(desired.current, score)) {
        setStatus(error ? { kind: "error", message: error } : { kind: "saved" });
      }
    }
  }

  function schedule(next: Draft, immediate = false) {
    clearTimeout(timer.current);
    queued.current = null;
    const { score } = validate(next, target);
    desired.current = score;
    if (!score) {
      setStatus({ kind: "idle" });
      return;
    }
    if (!inFlight.current && sameScore(persisted.current, score)) {
      setStatus({ kind: "saved" });
      return;
    }
    setStatus({ kind: "saving" });
    if (sameScore(inFlight.current, score)) return;
    const queue = () => {
      queued.current = score;
      void flush();
    };
    if (immediate) queue();
    else timer.current = setTimeout(queue, 500);
  }

  function change(next: Draft, immediate = false) {
    draftRef.current = next;
    setDraft(next);
    schedule(next, immediate);
  }

  const { error: validation } = validate(draft, target);
  const guidance = validation ?? (target && blurred && (draft.home || draft.away) && (!draft.home || !draft.away)
    ? "Bitte beide Set-Zahlen eingeben." : null);

  return (
    <div className="flex min-w-0 flex-col items-center gap-1 md:items-start">
      {matchFormat === "WINNER_ONLY" ? (
        <div className="flex w-full flex-wrap justify-center gap-2 md:w-auto md:justify-start" role="group" aria-label="Sieger tippen">
          {([["home", homeName], ["away", awayName]] as const).map(([side, name]) => {
            const selected = draft[side] === "1";
            return (
              <Button key={side} type="button" size="sm" variant={selected ? "default" : "outline"}
                className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere] md:min-h-7 md:flex-none"
                aria-pressed={selected} onClick={() => change({ home: side === "home" ? "1" : "0", away: side === "away" ? "1" : "0" }, true)}
              >{name}</Button>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start" role="group" aria-label="Ergebnis tippen"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              setBlurred(true);
              if (status.kind !== "error") schedule(draftRef.current, true);
            }
          }}>
          {([["home", homeName], ["away", awayName]] as const).map(([side, name], index) => (
            <div key={side} className="flex items-center gap-2">
              {index === 1 && <span className="text-sm text-muted-foreground">{matchFormat === "SETS" ? "-" : ":"}</span>}
              <Input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={`Tipp für ${name}`} aria-describedby={statusId}
                className="h-11 w-14 px-1 text-center text-base md:h-9 md:w-12 md:text-sm"
                value={draft[side]} placeholder="0" onChange={(e) => change({ ...draftRef.current, [side]: e.target.value })} />
            </div>
          ))}
          {target && <span className="text-xs text-muted-foreground">First to {target}</span>}
        </div>
      )}
      <div className="text-xs whitespace-normal" id={statusId} role="status">
        {guidance ? <span className="text-muted-foreground">{guidance}</span>
          : status.kind === "saving" ? <span className="text-muted-foreground">Speichert…</span>
          : status.kind === "saved" ? <span className="text-green-700 dark:text-green-400">✓ Gespeichert</span>
          : status.kind === "error" ? <span className="text-destructive">{status.message}</span> : null}
      </div>
      {status.kind === "error" && (
        <Button type="button" size="sm" variant="outline" className="min-h-11 md:min-h-0"
          onClick={() => schedule(draftRef.current, true)}>Erneut versuchen</Button>
      )}
    </div>
  );
}
