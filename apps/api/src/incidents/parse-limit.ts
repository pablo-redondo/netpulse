const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export function parseLimit(limitParam?: string): number {
  const parsed = Math.floor(Number(limitParam));
  return parsed > 0 ? Math.min(parsed, MAX_LIMIT) : DEFAULT_LIMIT;
}
