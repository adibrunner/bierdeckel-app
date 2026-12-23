interface ScoredEntry {
  userId: string;
  user: { name: string | null; email: string | null };
  pointsAwarded: number | null;
  date: Date;
}

interface Standing {
  userId: string;
  name: string;
  points: number;
  correct: number;
  total: number;
}

export interface PointsProgressionStep {
  index: number;
  date: number | null;
  points: Record<string, number>;
}

export function buildCompetitionStandings(entries: ScoredEntry[]) {
  const standingsMap = new Map<string, Standing>();
  const scoresByDate = new Map<number, Map<string, number>>();

  for (const { userId, user, pointsAwarded, date } of entries) {
    if (pointsAwarded === null) continue;

    const standing = standingsMap.get(userId) ?? {
      userId,
      name: user.name ?? user.email ?? "?",
      points: 0,
      correct: 0,
      total: 0,
    };
    standing.points += pointsAwarded;
    standing.total += 1;
    if (pointsAwarded > 0) standing.correct += 1;
    standingsMap.set(userId, standing);

    const timestamp = date.getTime();
    const scores = scoresByDate.get(timestamp) ?? new Map<string, number>();
    scores.set(userId, (scores.get(userId) ?? 0) + pointsAwarded);
    scoresByDate.set(timestamp, scores);
  }

  const standings = [...standingsMap.values()].sort((a, b) => b.points - a.points);
  const totals = Object.fromEntries(standings.map(({ userId }) => [userId, 0]));
  const progression: PointsProgressionStep[] = [{ index: 0, date: null, points: { ...totals } }];

  for (const [date, scores] of [...scoresByDate].sort(([a], [b]) => a - b)) {
    for (const [userId, points] of scores) totals[userId] += points;
    progression.push({ index: progression.length, date, points: { ...totals } });
  }

  return { standings, progression };
}
