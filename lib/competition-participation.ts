import { prisma } from "@/lib/prisma";

export async function getCompetitionParticipationCounts() {
  const counts = await prisma.$queryRaw<{ competitionId: string; count: number }[]>`
    SELECT "competitionId", COUNT(DISTINCT "userId")::int AS "count"
    FROM (
      SELECT f."competitionId", p."userId"
      FROM "Prediction" p JOIN "Fixture" f ON f.id = p."fixtureId"
      UNION ALL
      SELECT q."competitionId", a."userId"
      FROM "SpecialAnswer" a JOIN "SpecialQuestion" q ON q.id = a."specialQuestionId"
      UNION ALL
      SELECT p."competitionId", k."userId"
      FROM "ProjectionPick" k JOIN "Projection" p ON p.id = k."projectionId"
    ) AS submissions
    GROUP BY "competitionId"
  `;
  return new Map(counts.map(({ competitionId, count }) => [competitionId, count]));
}
