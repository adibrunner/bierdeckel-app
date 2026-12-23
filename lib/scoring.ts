import type { CompetitionRound, MatchFormat } from "@prisma/client";

export interface ScoringRuleDefinition {
  correctScore?: number;
  correctWinner?: number;
  correctDraw?: number;
}

export interface FootballPrediction {
  homeGoals: number;
  awayGoals: number;
}

export interface FootballResult {
  homeGoals: number;
  awayGoals: number;
}

interface MatchScore {
  home: number;
  away: number;
}

interface MatchPrediction {
  home?: number;
  away?: number;
  winner?: "home" | "away";
}

export function getFixtureScoring(
  round: Pick<CompetitionRound, "matchFormat" | "pointsExact" | "pointsWinner" | "pointsDraw"> | null,
  ruleDefinition: unknown,
) {
  const legacy = ruleDefinition as ScoringRuleDefinition | null | undefined;
  return {
    format: round?.matchFormat ?? "SCORE",
    rules: {
      correctScore: round?.pointsExact ?? legacy?.correctScore ?? 3,
      correctWinner: round?.pointsWinner ?? legacy?.correctWinner ?? 1,
      correctDraw: round?.pointsDraw ?? legacy?.correctDraw ?? 2,
    },
  };
}

function winner({ home, away }: MatchScore, format: MatchFormat) {
  return home > away ? "home" : away > home || format !== "SCORE" ? "away" : "draw";
}

export function scoreMatchPrediction(
  prediction: MatchPrediction,
  result: MatchScore,
  rules: ScoringRuleDefinition,
  format: MatchFormat,
): number {
  const actualWinner = winner(result, format);
  if (format === "WINNER_ONLY" && prediction.winner) {
    return prediction.winner === actualWinner ? rules.correctWinner ?? 0 : 0;
  }
  const { home, away } = prediction;
  if (home === undefined || away === undefined) return 0;

  const predictedWinner = winner({ home, away }, format);
  const outcomePoints = predictedWinner === actualWinner
    ? (actualWinner === "draw" ? rules.correctDraw : rules.correctWinner) ?? 0
    : 0;
  const exactBonus = format !== "WINNER_ONLY" && home === result.home && away === result.away
    ? rules.correctScore ?? 0
    : 0;
  return outcomePoints + exactBonus;
}

export function scoreFootballPrediction(
  prediction: FootballPrediction,
  result: FootballResult,
  rules: ScoringRuleDefinition
): number {
  return scoreMatchPrediction(
    { home: prediction.homeGoals, away: prediction.awayGoals },
    { home: result.homeGoals, away: result.awayGoals },
    rules,
    "SCORE",
  );
}
