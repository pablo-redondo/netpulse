const DEFAULT_HOURS = 24;
const MAX_HOURS = 720; // 30 dias

export function parseHours(hoursParam?: string): number {
  const parsed = Number(hoursParam);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_HOURS;
  }
  return Math.min(parsed, MAX_HOURS);
}
