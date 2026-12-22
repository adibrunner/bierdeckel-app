import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { notFound } from "next/navigation";
import { CreateParticipantForm } from "@/components/admin/create-participant-form";
import { ParticipantsList } from "@/components/admin/participants-list";

export default async function AdminParticipantsPage() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") notFound();

  const participants = await prisma.participant.findMany({
    orderBy: { name: "asc" },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Spieler, Teams &amp; Länder</h1>
        <p className="text-muted-foreground mt-1">
          Gemeinsame Liste für alle Wettbewerbe
        </p>
      </div>

      <CreateParticipantForm />

      <ParticipantsList participants={participants} />
    </div>
  );
}
