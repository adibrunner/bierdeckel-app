import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { CompetitionTime } from "@/components/competitions/competition-time";
import { ProjectionAdminPanel } from "@/components/competitions/projection-admin-panel";
import { ProjectionBracket, type SubmittedProjection } from "@/components/competitions/projection-bracket";
import { Badge } from "@/components/ui/badge";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { projectionDisplayTitle, slotKey, type ProjectionRound } from "@/lib/projection";
import { slotOrder } from "@/lib/projection-store";

export default async function ProjectionPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const isAdmin = session.user.role === "ADMIN";
  const { id } = await params;
  const competition = await prisma.competition.findUnique({
    where: { id },
    select: {
      name: true, participantType: true,
      projection: { include: { slots: { orderBy: slotOrder } } },
    },
  });
  if (!competition || (!competition.projection && !isAdmin)) notFound();
  const projection = competition.projection;
  const locked = !!projection && projection.deadline <= new Date();
  const round0 = projection?.slots.filter((slot) => slot.roundIndex === 0) ?? [];
  const roundConfig = projection?.roundConfig as unknown as ProjectionRound[] | undefined;
  const entrantIds = round0.flatMap(({ homeParticipantId, awayParticipantId }) =>
    [homeParticipantId, awayParticipantId].filter((id): id is string => id !== null)
  );

  const [participants, rounds, picks] = await Promise.all([
    prisma.participant.findMany({
      where: isAdmin
        ? { OR: [{ type: competition.participantType }, { id: { in: entrantIds } }] }
        : { id: { in: entrantIds } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    projection && isAdmin ? prisma.competitionRound.findMany({
      where: { competitionId: id },
      select: {
        id: true,
        name: true,
        fixtures: {
          where: { status: { not: "CANCELLED" } },
          select: { homeParticipantId: true, awayParticipantId: true },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        },
      },
      orderBy: { order: "asc" },
    }) : [],
    projection ? prisma.projectionPick.findMany({
      where: { projectionId: projection.id, ...(locked ? {} : { userId }) },
      select: {
        userId: true, pickedParticipantId: true, pointsAwarded: true,
        user: { select: { name: true } },
        slot: { select: { roundIndex: true, slotIndex: true } },
      },
    }) : [],
  ]);

  const entries = new Map<string, SubmittedProjection>();
  for (const pick of picks) {
    const key = slotKey(pick.slot.roundIndex, pick.slot.slotIndex);
    const entry = entries.get(pick.userId) ?? {
      userId: pick.userId, name: pick.user.name ?? "Ohne Namen", points: 0, picks: {}, scored: {},
    };
    entry.picks[key] = pick.pickedParticipantId;
    entry.scored[key] = pick.pointsAwarded;
    entry.points += pick.pointsAwarded ?? 0;
    entries.set(pick.userId, entry);
  }
  const submitted = locked ? [...entries.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)) : [];
  const names = Object.fromEntries(participants.map((participant) => [participant.id, participant.name]));
  const editorKey = `${projection?.id ?? "new"}:${projection?.roundCount ?? ""}`;

  return (
    <div className="min-w-0 space-y-6">
      <Link href={`/competitions/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {competition.name}
      </Link>
      <header className="space-y-2">
        <p className="text-sm text-muted-foreground">Vorhersage / Turnierbaum</p>
        <h1 className="text-2xl font-bold tracking-tight">{projection ? projectionDisplayTitle(projection.title) : "Vorhersage einrichten"}</h1>
        {projection && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>Deadline: <CompetitionTime instant={projection.deadline} /></span>
            {locked && <Badge variant="secondary"><Lock className="size-3" /> Gesperrt</Badge>}
          </div>
        )}
      </header>
      {isAdmin && (
        <ProjectionAdminPanel
          key={editorKey}
          competitionId={id}
          projection={projection && roundConfig ? {
            title: projection.title, deadline: projection.deadline, roundCount: projection.roundCount, roundConfig,
          } : null}
          pairs={round0.map(({ slotIndex, homeParticipantId, awayParticipantId }) => ({ slotIndex, homeParticipantId, awayParticipantId }))}
          participants={participants}
          rounds={rounds}
        />
      )}
      {projection && roundConfig && (
        <ProjectionBracket
          key={editorKey}
          competitionId={id}
          roundConfig={roundConfig}
          slots={projection.slots}
          participants={names}
          own={entries.get(userId)}
          submitted={submitted}
          isAdmin={isAdmin}
          locked={locked}
        />
      )}
    </div>
  );
}
