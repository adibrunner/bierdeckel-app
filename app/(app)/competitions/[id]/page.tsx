import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { competitionParticipantWhere } from "@/lib/competition-participants";
import { buildCompetitionStandings } from "@/lib/competition-standings";
import { projectionDisplayTitle } from "@/lib/projection";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AddFixtureForm } from "@/components/competitions/add-fixture-form";
import { CompetitionTime } from "@/components/competitions/competition-time";
import { FixtureActions } from "@/components/competitions/fixture-actions";
import { InlineCreateParticipant } from "@/components/competitions/inline-create-participant";
import { PredictionRow } from "@/components/competitions/prediction-row";
import { EnterResultForm } from "@/components/competitions/enter-result-form";
import { AddSpecialQuestionForm } from "@/components/competitions/add-special-question-form";
import { SpecialQuestionCard } from "@/components/competitions/special-question-card";
import { ManageRoundsPanel } from "@/components/competitions/manage-rounds-panel";
import { PointsProgressionChart } from "@/components/competitions/points-progression-chart";
import { CalendarDays, Trophy, Lock, Star } from "lucide-react";

export default async function CompetitionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const isAdmin = session.user.role === "ADMIN";
  const userId = session.user.id;
  const now = new Date();

  const competition = await prisma.competition.findUnique({
    where: { id },
    include: {
      scoringRules: true,
      rounds: { orderBy: { order: "asc" } },
      projection: {
        select: {
          title: true, deadline: true, roundCount: true,
          picks: { where: { userId }, select: { pointsAwarded: true } },
        },
      },
      fixtures: {
        orderBy: { startsAt: "asc" },
        include: {
          homeParticipant: true,
          awayParticipant: true,
          round: true,
          predictions: {
            where: { userId },
          },
        },
      },
    },
  });

  if (!competition) notFound();

  const specialQuestions = await prisma.specialQuestion.findMany({
    where: { competitionId: id, isActive: true },
    orderBy: { deadline: "asc" },
    include: {
      answers: { where: { userId } },
    },
  });

  const participantSelect = { id: true, name: true, type: true } as const;
  const [competitionParticipants, globalParticipants] = await Promise.all([
    prisma.participant.findMany({
      where: competitionParticipantWhere(id),
      orderBy: { name: "asc" },
      select: participantSelect,
    }),
    isAdmin || specialQuestions.some((question) =>
      (question.type === "SINGLE_PARTICIPANT" || question.type === "MULTIPLE_PARTICIPANTS") && !question.participantType
    )
      ? prisma.participant.findMany({
          where: isAdmin ? {} : { type: competition.participantType },
          orderBy: { name: "asc" },
          select: participantSelect,
        })
      : Promise.resolve([]),
  ]);
  const participants = globalParticipants.filter((participant) => participant.type === competition.participantType);
  const competitionParticipantIds = new Set(competitionParticipants.map((participant) => participant.id));

  const rules = competition.scoringRules[0]?.ruleDefinition as {
    correctScore: number;
    correctWinner: number;
    correctDraw: number;
  } | null;

  // ─── Leaderboard ─────────────────────────────────────────────────────────────
  const projection = competition.projection;
  const projectionLocked = !!projection && projection.deadline <= now;
  const [allPredictions, allSpecialAnswers, allProjectionPicks] = await Promise.all([
    prisma.prediction.findMany({
      where: { fixture: { competitionId: id }, pointsAwarded: { not: null } },
      select: {
        userId: true,
        pointsAwarded: true,
        fixture: { select: { startsAt: true } },
        user: { select: { name: true, email: true } },
      },
    }),
    prisma.specialAnswer.findMany({
      where: { specialQuestion: { competitionId: id }, pointsAwarded: { not: null } },
      select: {
        userId: true,
        pointsAwarded: true,
        specialQuestion: { select: { deadline: true } },
        user: { select: { name: true, email: true } },
      },
    }),
    projectionLocked ? prisma.projectionPick.findMany({
      where: { projection: { competitionId: id }, pointsAwarded: { not: null } },
      select: {
        userId: true,
        pointsAwarded: true,
        user: { select: { name: true, email: true } },
        slot: { select: { resolvedAt: true, projection: { select: { deadline: true } } } },
      },
    }) : [],
  ]);

  const { standings, progression } = buildCompetitionStandings([
    ...allPredictions.map(({ fixture, ...prediction }) => ({ ...prediction, date: fixture.startsAt })),
    ...allSpecialAnswers.map(({ specialQuestion, ...answer }) => ({ ...answer, date: specialQuestion.deadline })),
    ...allProjectionPicks.map(({ slot, ...pick }) => ({ ...pick, date: slot.resolvedAt ?? slot.projection.deadline })),
  ]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{competition.name}</h1>
          <p className="text-muted-foreground mt-1">{competition.sport}</p>
          {competition.description && (
            <p className="text-sm text-muted-foreground mt-1">{competition.description}</p>
          )}
          <div className="flex items-center gap-1 mt-2 text-sm text-muted-foreground">
            <CalendarDays className="h-4 w-4" />
            <span>
              {new Date(competition.startDate).toLocaleDateString("de-DE")}
              {competition.endDate
                ? ` – ${new Date(competition.endDate).toLocaleDateString("de-DE")}`
                : ""}
            </span>
          </div>
        </div>
        <Badge variant={competition.status === "ACTIVE" ? "default" : "secondary"}>
          {{ ACTIVE: "Aktiv", FINISHED: "Abgeschlossen", ARCHIVED: "Archiviert" }[competition.status] ?? competition.status}
        </Badge>
      </div>

      {(projection || isAdmin) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vorhersage / Turnierbaum</CardTitle>
            <CardDescription>
              {projection ? projectionDisplayTitle(projection.title) : "Richte eine separate Prognose für alle Runden bis zum Finale ein."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            {projection && (
              <>
                <span className="text-sm text-muted-foreground">Deadline: <CompetitionTime instant={projection.deadline} /></span>
                <Badge variant="secondary">
                  {projectionLocked ? (
                    <><Lock className="size-3" /> Gesperrt · {projection.picks.reduce((sum, pick) => sum + (pick.pointsAwarded ?? 0), 0)} Pkt.</>
                  ) : `${projection.picks.length} / ${2 ** projection.roundCount - 1} Spiele getippt`}
                </Badge>
              </>
            )}
            <Link href={`/competitions/${id}/projection`} className={buttonVariants({ size: "sm" })}>
              {projection ? "Zum Turnierbaum" : "Vorhersage einrichten"}
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Scoring rules info */}
      {rules && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span>Bonus exaktes Ergebnis: <strong className="text-foreground">+{rules.correctScore} Pkt.</strong></span>
          <span>Richtiger Gewinner: <strong className="text-foreground">{rules.correctWinner} Pkt.</strong></span>
          <span>Unentschieden: <strong className="text-foreground">{rules.correctDraw} Pkt.</strong></span>
        </div>
      )}

      {/* Admin tools */}
      {isAdmin && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Verwaltung</CardTitle>
              <Link href={`/admin/competitions/${id}/participation`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Teilnahmeübersicht
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <ManageRoundsPanel competitionId={id} rounds={competition.rounds} />
            <InlineCreateParticipant
              competitionId={id}
              participantType={competition.participantType}
              availableParticipants={globalParticipants.filter((participant) => !competitionParticipantIds.has(participant.id))}
            />
            <div>
              <p className="text-sm font-semibold mb-3">Spiel hinzufügen</p>
              <AddFixtureForm competitionId={id} participants={participants} rounds={competition.rounds} />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Fixtures + predictions — grouped by round */}
      {(() => {
        if (competition.fixtures.length === 0) {
          return (
            <Card>
              <CardContent className="p-6">
                <p className="text-muted-foreground text-sm">Noch keine Spiele eingetragen.</p>
              </CardContent>
            </Card>
          );
        }

        // Group fixtures: keyed by roundId (or null for unassigned)
        const roundOrder = competition.rounds.map((r) => r.id);
        const grouped = new Map<string | null, typeof competition.fixtures>();
        for (const f of competition.fixtures) {
          const key = f.roundId ?? null;
          if (!grouped.has(key)) grouped.set(key, []);
          grouped.get(key)!.push(f);
        }
        // Sort groups: rounds in order, then unassigned last
        const sortedKeys: (string | null)[] = [
          ...roundOrder.filter((rid) => grouped.has(rid)),
          ...(grouped.has(null) ? [null] : []),
        ];

        return (
          <div className="space-y-4">
            {sortedKeys.map((roundId) => {
              const roundObj = roundId ? competition.rounds.find((r) => r.id === roundId) : null;
              const matchFormat = (roundObj?.matchFormat ?? "SCORE") as "SCORE" | "SETS" | "WINNER_ONLY";
              const setsToWin = roundObj?.setsToWin ?? null;
              const fixtures = grouped.get(roundId)!;

              return (
                <Card key={roundId ?? "__none__"}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">
                      {roundObj ? roundObj.name : "Spiele &amp; Tipps"}
                      {roundObj && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          {matchFormat === "SCORE" && "Ergebnis tipppen"}
                          {matchFormat === "SETS" && `Sets tipppen${setsToWin ? ` (First to ${setsToWin})` : ""}`}
                          {matchFormat === "WINNER_ONLY" && "Sieger tippen"}
                        </span>
                      )}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table className="max-md:block">
                      <TableHeader className="max-md:sr-only">
                        <TableRow>
                          <TableHead>Datum</TableHead>
                          <TableHead>Spiel</TableHead>
                          <TableHead>Ergebnis</TableHead>
                          <TableHead>Dein Tipp</TableHead>
                          <TableHead className="text-right">Punkte</TableHead>
                          {isAdmin && <TableHead>Aktionen</TableHead>}
                        </TableRow>
                      </TableHeader>
                      <TableBody className="max-md:block max-md:divide-y">
                        {fixtures.map((fixture) => {
                          const locked = fixture.startsAt <= now || fixture.status === "FINISHED";
                          const myPred = fixture.predictions[0];
                          const predVal = myPred?.prediction as { home?: number; away?: number; winner?: string } | undefined;
                          const result = fixture.result as { home: number; away: number } | null;
                          const fmtDisplay = matchFormat === "SETS" ? "-" : ":";

                          return (
                            <TableRow key={fixture.id} data-fixture={fixture.id}
                              className="max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto_auto] max-md:items-center max-md:gap-x-2 max-md:gap-y-3 max-md:border-0 max-md:px-4 max-md:py-4 max-md:[&>td]:p-0">
                              <TableCell className="text-sm text-muted-foreground whitespace-nowrap max-md:col-start-1 max-md:row-start-1">
                                <div className="flex items-center gap-1">
                                  {locked && <Lock className="h-3 w-3" />}
                                  <CompetitionTime instant={fixture.startsAt} />
                                </div>
                              </TableCell>
                              <TableCell className="font-medium max-md:col-span-full max-md:row-start-2 max-md:text-center max-md:whitespace-normal max-md:[overflow-wrap:anywhere]">
                                {fixture.homeParticipant.name}
                                <span className="text-muted-foreground mx-1">–</span>
                                {fixture.awayParticipant.name}
                              </TableCell>
                              <TableCell className={fixture.status !== "FINISHED" && isAdmin
                                ? "max-md:col-span-full max-md:row-start-4 max-md:border-t max-md:pt-3! max-md:whitespace-normal"
                                : "max-md:col-start-2 max-md:row-start-1"}>
                                {fixture.status === "FINISHED" && result ? (
                                  <span className="font-semibold max-md:rounded-md max-md:bg-muted max-md:px-2 max-md:py-1">
                                    {result.home} {fmtDisplay} {result.away}
                                  </span>
                                ) : isAdmin ? (
                                  <EnterResultForm
                                    fixtureId={fixture.id}
                                    matchFormat={matchFormat}
                                    setsToWin={setsToWin}
                                    homeName={fixture.homeParticipant.name}
                                    awayName={fixture.awayParticipant.name}
                                    existingHome={result?.home}
                                    existingAway={result?.away}
                                  />
                                ) : (
                                  <span className="hidden text-xs text-muted-foreground md:inline">–</span>
                                )}
                              </TableCell>
                              <TableCell className="max-md:col-span-full max-md:row-start-3 max-md:text-center max-md:whitespace-normal max-md:[overflow-wrap:anywhere]">
                                {locked && <span className="text-sm text-muted-foreground md:hidden">Dein Tipp: </span>}
                                <PredictionRow
                                  fixtureId={fixture.id}
                                  matchFormat={matchFormat}
                                  setsToWin={setsToWin}
                                  homeName={fixture.homeParticipant.name}
                                  awayName={fixture.awayParticipant.name}
                                  existingHome={predVal?.home}
                                  existingAway={predVal?.away}
                                  existingWinner={predVal?.winner}
                                  locked={locked}
                                />
                              </TableCell>
                              <TableCell className="text-right max-md:col-start-3 max-md:row-start-1">
                                {myPred?.pointsAwarded !== null && myPred?.pointsAwarded !== undefined ? (
                                  <span className="font-semibold max-md:rounded-md max-md:bg-muted max-md:px-2 max-md:py-1">
                                    {myPred.pointsAwarded}<span className="md:hidden"> Pkt.</span>
                                  </span>
                                ) : (
                                  <span className="hidden text-muted-foreground md:inline">–</span>
                                )}
                              </TableCell>
                              {isAdmin && (
                                <TableCell className="whitespace-normal max-md:col-span-full max-md:row-start-5">
                                  <FixtureActions
                                    competitionId={id}
                                    fixture={{
                                      id: fixture.id,
                                      startsAt: fixture.startsAt,
                                      roundId: fixture.roundId,
                                      home: fixture.homeParticipant,
                                      away: fixture.awayParticipant,
                                    }}
                                    participants={participants}
                                    rounds={competition.rounds}
                                    matchFormat={matchFormat}
                                    setsToWin={setsToWin}
                                    result={fixture.status === "FINISHED" ? result : null}
                                  />
                                </TableCell>
                              )}
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        );
      })()}

      {/* Special Questions */}
      {(specialQuestions.length > 0 || isAdmin) && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Star className="h-5 w-5" /> Spezialtipps
          </h2>
          {isAdmin && <AddSpecialQuestionForm competitionId={id} participantType={competition.participantType} />}
          <div className="grid gap-4 sm:grid-cols-2">
            {specialQuestions.map((sq) => (
              <SpecialQuestionCard
                key={sq.id}
                question={sq}
                participants={sq.type === "NUMBER" || sq.type === "YES_NO" ? [] : sq.participantType
                  ? competitionParticipants.filter((participant) => participant.type === sq.participantType)
                  : participants}
                existingAnswer={
                  sq.answers[0]
                    ? { answer: sq.answers[0].answer, pointsAwarded: sq.answers[0].pointsAwarded }
                    : undefined
                }
                isAdmin={isAdmin}
              />
            ))}
          </div>
        </div>
      )}

      {/* Leaderboard */}
      {standings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Punkteverlauf</CardTitle>
            <CardDescription>Kumulierte Punkte aus Spieltipps, Spezialtipps und Turniervorhersagen.</CardDescription>
          </CardHeader>
          <CardContent>
            <PointsProgressionChart
              data={progression}
              players={standings.map((standing) => ({
                userId: standing.userId,
                name: standing.name,
                isViewer: standing.userId === userId,
              }))}
            />
          </CardContent>
        </Card>
      )}
      {standings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Trophy className="h-4 w-4" /> Tabelle
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table className="max-sm:[&_td]:px-2 max-sm:[&_th]:px-2">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="text-right">Punkte</TableHead>
                  <TableHead className="text-right">Richtig</TableHead>
                  <TableHead className="text-right">Quote</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {standings.map((s, i) => (
                  <TableRow key={s.userId}>
                    <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                    <TableCell className="max-w-[min(140px,34vw)] truncate font-medium sm:max-w-none" title={s.name}>{s.name}</TableCell>
                    <TableCell className="text-right font-semibold">{s.points}</TableCell>
                    <TableCell className="text-right">{s.correct}/{s.total}</TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
