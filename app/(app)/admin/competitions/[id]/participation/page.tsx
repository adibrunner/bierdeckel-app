import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CompetitionParticipationReport } from "@/components/admin/competition-participation-report";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function CompetitionParticipationPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "ADMIN") notFound();
  const admin = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
  if (admin?.role !== "ADMIN") notFound();

  const { id } = await params;
  const competition = await prisma.competition.findUnique({
    where: { id },
    select: {
      name: true,
      fixtures: {
        orderBy: { startsAt: "asc" },
        select: {
          id: true, startsAt: true, status: true,
          homeParticipant: { select: { name: true } },
          awayParticipant: { select: { name: true } },
          predictions: { select: { userId: true } },
        },
      },
      specialQuestions: {
        orderBy: { deadline: "asc" },
        select: { id: true, question: true, deadline: true, isActive: true, answers: { select: { userId: true } } },
      },
      projection: { select: { id: true, _count: { select: { slots: true } } } },
    },
  });
  if (!competition) notFound();

  const [accounts, pickCounts] = await Promise.all([
    prisma.user.findMany({ select: { id: true, name: true, email: true }, orderBy: [{ name: "asc" }, { email: "asc" }] }),
    competition.projection ? prisma.projectionPick.groupBy({
      by: ["userId"],
      where: { projectionId: competition.projection.id },
      _count: { _all: true },
    }) : [],
  ]);

  return (
    <div className="space-y-6">
      <Link href={`/competitions/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {competition.name}
      </Link>
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Teilnahmeübersicht</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Für alle aktuell registrierten Konten. Angezeigt wird nur, ob Tipps abgegeben wurden, nicht ihr Inhalt.
        </p>
      </header>
      <CompetitionParticipationReport
        accounts={accounts}
        fixtures={competition.fixtures.map((fixture) => ({
          id: fixture.id,
          title: `${fixture.homeParticipant.name} – ${fixture.awayParticipant.name}`,
          date: fixture.startsAt,
          submittedIds: fixture.predictions.map(({ userId }) => userId),
          note: fixture.status === "CANCELLED" ? "Abgesagt" : undefined,
        }))}
        specialTips={competition.specialQuestions.map((question) => ({
          id: question.id,
          title: question.question,
          date: question.deadline,
          submittedIds: question.answers.map(({ userId }) => userId),
          note: question.isActive ? undefined : "Inaktiv",
        }))}
        projection={competition.projection ? {
          totalSlots: competition.projection._count.slots,
          pickedSlots: Object.fromEntries(pickCounts.map(({ userId, _count }) => [userId, _count._all])),
        } : null}
      />
    </div>
  );
}
