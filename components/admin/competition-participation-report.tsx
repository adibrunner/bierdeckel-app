"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { CompetitionTime } from "@/components/competitions/competition-time";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Account {
  id: string;
  name: string | null;
  email: string;
}

interface SubmissionItem {
  id: string;
  title: string;
  date: Date;
  submittedIds: string[];
  note?: string;
}

interface Props {
  accounts: Account[];
  fixtures: SubmissionItem[];
  specialTips: SubmissionItem[];
  projection: { totalSlots: number; pickedSlots: Record<string, number> } | null;
}

export function CompetitionParticipationReport({ accounts, fixtures, specialTips, projection }: Props) {
  const completed = projection ? accounts.filter((user) => projection.totalSlots > 0 && projection.pickedSlots[user.id] === projection.totalSlots).length : 0;
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Vorhersage / Turnierbaum</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {projection ? (
            <>
              <p className="text-sm text-muted-foreground">{completed} / {accounts.length} vollständig</p>
              <ul className="divide-y">
                {accounts.map((account) => {
                  const picked = projection.pickedSlots[account.id] ?? 0;
                  const complete = projection.totalSlots > 0 && picked === projection.totalSlots;
                  return (
                    <li key={account.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <AccountName account={account} />
                      <Badge variant={complete ? "default" : "secondary"}>
                        {complete ? "Vollständig" : picked > 0 ? "Teilweise" : "Nicht abgegeben"} · {picked} / {projection.totalSlots}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : <p className="text-sm text-muted-foreground">Keine Vorhersage eingerichtet.</p>}
        </CardContent>
      </Card>
      <SubmissionSection title="Spieltipps" items={fixtures} accounts={accounts} />
      <SubmissionSection title="Spezialtipps" items={specialTips} accounts={accounts} />
    </>
  );
}

function SubmissionSection({ title, items, accounts }: { title: string; items: SubmissionItem[]; accounts: Account[] }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent>
        {!items.length && <p className="text-sm text-muted-foreground">Keine Einträge vorhanden.</p>}
        <ul className="divide-y">
          {items.map((item) => {
            const open = expanded === item.id;
            return (
              <li key={item.id}>
                <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : item.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 py-2 text-left">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="block font-medium">{item.title}</span>
                    <span className="text-xs text-muted-foreground"><CompetitionTime instant={item.date} />{item.note && ` · ${item.note}`}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <Badge variant="outline">{item.submittedIds.length} / {accounts.length}</Badge>
                    {open ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
                  </span>
                </button>
                {open && <SubmissionDetail accounts={accounts} submittedIds={item.submittedIds} />}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function SubmissionDetail({ accounts, submittedIds }: { accounts: Account[]; submittedIds: string[] }) {
  const submitted = new Set(submittedIds);
  return (
    <div className="grid gap-3 pb-3 sm:grid-cols-2">
      {[true, false].map((isSubmitted) => {
        const group = accounts.filter((account) => submitted.has(account.id) === isSubmitted);
        return (
          <div key={String(isSubmitted)} className="min-w-0 space-y-1 rounded-md border p-3">
            <h3 className="text-sm font-medium">{isSubmitted ? "Abgegeben" : "Nicht abgegeben"} ({group.length})</h3>
            {group.length ? (
              <ul className="space-y-1">{group.map((account) => <li key={account.id}><AccountName account={account} /></li>)}</ul>
            ) : <p className="text-xs text-muted-foreground">Keine</p>}
          </div>
        );
      })}
    </div>
  );
}

function AccountName({ account }: { account: Account }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <p className="text-sm">{account.name || account.email}</p>
      {account.name && <p className="text-xs text-muted-foreground">{account.email}</p>}
    </div>
  );
}
