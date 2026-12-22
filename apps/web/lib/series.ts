import type { HourlyStat } from '@netpulse/shared-types';

const HOUR = 3_600_000;

export interface Bucket {
  /** Inicio del tramo, en ms. */
  time: number;
  /** null: en este tramo no se midió ninguna latencia. */
  latency: number | null;
  total: number;
  ok: number;
}

/** Horas por tramo: 24 puntos al día, 56 en la semana y 60 en el mes. */
function stepHours(hours: number): number {
  if (hours <= 24) return 1;
  return hours <= 168 ? 3 : 12;
}

/**
 * Reparte el histórico en tramos de duración fija que cubren la ventana
 * entera, incluidos los tramos sin datos. El backend solo devuelve horas con
 * comprobaciones; dibujarlas seguidas escondería los huecos (y los hay: en el
 * plan gratuito el backend duerme cuando nadie lo visita).
 */
export function toBuckets(stats: HourlyStat[], hours: number, now = Date.now()): Bucket[] {
  const step = stepHours(hours) * HOUR;
  const count = (hours * HOUR) / step;
  const start = (Math.floor(now / HOUR) + 1) * HOUR - count * step;

  const sums = Array.from({ length: count }, () => ({ weighted: 0, measured: 0, total: 0, ok: 0 }));
  for (const stat of stats) {
    const sum = sums[Math.floor((new Date(stat.hourBucket).getTime() - start) / step)];
    if (!sum) continue;
    sum.total += stat.totalChecks;
    sum.ok += stat.successChecks;
    if (stat.avgLatencyMs !== null) {
      const weight = stat.latencyChecks || 1;
      sum.weighted += stat.avgLatencyMs * weight;
      sum.measured += weight;
    }
  }

  return sums.map((sum, index) => ({
    time: start + index * step,
    latency: sum.measured > 0 ? sum.weighted / sum.measured : null,
    total: sum.total,
    ok: sum.ok,
  }));
}

export function bucketState(bucket: Bucket): 'none' | 'ok' | 'warn' | 'bad' {
  if (bucket.total === 0) return 'none';
  const ratio = bucket.ok / bucket.total;
  if (ratio >= 0.995) return 'ok';
  return ratio >= 0.5 ? 'warn' : 'bad';
}

/** Junta tramos hasta dejar como mucho `max`, para tiras estrechas. */
export function condense(buckets: Bucket[], max: number): Bucket[] {
  const size = Math.ceil(buckets.length / max);
  if (size <= 1) return buckets;
  const out: Bucket[] = [];
  for (let i = 0; i < buckets.length; i += size) {
    const group = buckets.slice(i, i + size);
    out.push({
      time: group[0].time,
      latency: null,
      total: group.reduce((sum, b) => sum + b.total, 0),
      ok: group.reduce((sum, b) => sum + b.ok, 0),
    });
  }
  return out;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
