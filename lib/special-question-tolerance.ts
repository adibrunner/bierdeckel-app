export type ToleranceTier = {
  maxDeviationPercent: number;
  pointsPercent: number;
};

export const defaultToleranceTiers: readonly ToleranceTier[] = [
  { maxDeviationPercent: 2, pointsPercent: 90 },
  { maxDeviationPercent: 5, pointsPercent: 50 },
  { maxDeviationPercent: 10, pointsPercent: 25 },
  { maxDeviationPercent: 20, pointsPercent: 10 },
];

export const maxToleranceTiers = 32;

export function parseToleranceTiers(value: unknown): ToleranceTier[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > maxToleranceTiers) return null;
  const tiers: ToleranceTier[] = [];
  const seen = new Set<number>();
  for (const tier of value as unknown[]) {
    if (typeof tier !== "object" || tier === null ||
      !("maxDeviationPercent" in tier) || !("pointsPercent" in tier)) return null;
    const { maxDeviationPercent, pointsPercent } = tier;
    if (
      typeof maxDeviationPercent !== "number" || !Number.isFinite(maxDeviationPercent) ||
      maxDeviationPercent <= 0 || seen.has(maxDeviationPercent) ||
      typeof pointsPercent !== "number" || !Number.isFinite(pointsPercent) ||
      pointsPercent < 0 || pointsPercent > 100
    ) return null;
    tiers.push({ maxDeviationPercent, pointsPercent });
    seen.add(maxDeviationPercent);
  }
  return tiers.sort((a, b) => a.maxDeviationPercent - b.maxDeviationPercent);
}

export function resolveToleranceTiers(stored: unknown): readonly ToleranceTier[] {
  return parseToleranceTiers(stored) ?? defaultToleranceTiers;
}

export function scoreNumericSpecialAnswer(
  given: number, correct: number, maxPoints: number, tiers: readonly ToleranceTier[],
): number {
  if (given === correct) return maxPoints;
  if (correct <= 0) return 0;
  const deviation = Math.abs(given - correct) / correct;
  const tier = tiers.find(({ maxDeviationPercent }) => deviation <= maxDeviationPercent / 100);
  return tier ? Math.round(maxPoints * (tier.pointsPercent / 100)) : 0;
}
