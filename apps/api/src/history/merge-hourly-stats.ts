import type { HourlyStat } from '#prisma/client';
import { CENTRAL_PROBE_ID } from '../consensus/intervals';

/** Cobertura minima, respecto a la mejor, para poder ser la referencia. */
const COVERAGE = 0.9;

/**
 * Sonda cuyas latencias representan al servicio. No se promedian entre sondas:
 * Oregon y Madrid miden cosas distintas, y la media daria un salto cada vez que
 * una de las dos se desconecta, sin que el servicio hubiera cambiado.
 *
 * Gana la que mas horas cubre. Entre las que cubren casi lo mismo se prefiere
 * siempre la misma, para que la grafica no cambie de escala entre visitas.
 */
export function latencyReference(
  stats: Pick<HourlyStat, 'probeId' | 'latencyChecks'>[],
): string | null {
  const hours = new Map<string, number>();
  for (const stat of stats) {
    if (stat.latencyChecks > 0) {
      hours.set(stat.probeId, (hours.get(stat.probeId) ?? 0) + 1);
    }
  }
  const best = Math.max(0, ...hours.values());
  const candidates = [...hours]
    .filter(([, covered]) => covered >= best * COVERAGE)
    .map(([probeId]) => probeId)
    .sort();
  if (candidates.includes(CENTRAL_PROBE_ID)) return CENTRAL_PROBE_ID;
  return candidates[0] ?? null;
}

/**
 * Una fila por hora: las comprobaciones se suman entre todas las sondas y la
 * latencia es la de la referencia.
 */
export function mergeHourlyStats(stats: HourlyStat[]): HourlyStat[] {
  const reference = latencyReference(stats);
  const byHour = new Map<number, HourlyStat>();
  for (const stat of stats) {
    const hour = stat.hourBucket.getTime();
    const merged = byHour.get(hour) ?? {
      ...stat,
      totalChecks: 0,
      successChecks: 0,
      latencyChecks: 0,
      avgLatencyMs: null,
    };
    merged.totalChecks += stat.totalChecks;
    merged.successChecks += stat.successChecks;
    if (stat.probeId === reference) {
      merged.latencyChecks = stat.latencyChecks;
      merged.avgLatencyMs = stat.avgLatencyMs;
    }
    byHour.set(hour, merged);
  }
  return [...byHour.values()].sort(
    (a, b) => a.hourBucket.getTime() - b.hourBucket.getTime(),
  );
}
