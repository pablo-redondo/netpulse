import { Injectable } from '@nestjs/common';
import type { LatencyBaseline } from '@netpulse/shared-types';
import type { Prisma } from '#prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toBaseline } from './pace';

const HOUR = 3_600_000;
const WINDOW = 14 * 24 * HOUR;

export function baselineKey(serviceId: string, probeId: string): string {
  return `${serviceId}|${probeId}`;
}

@Injectable()
export class BaselineService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Ritmo normal de cada servicio desde cada sonda, con las dos ultimas semanas.
   * Cada sonda se compara consigo misma: lo que es lento desde Madrid puede ser
   * lo de siempre desde Oregon.
   *
   * Se calcula en Postgres para no traer miles de filas en cada ronda. La hora
   * en curso y la anterior se quedan fuera, porque son las que se juzgan.
   */
  async load(
    serviceIds: string[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Map<string, LatencyBaseline>> {
    if (serviceIds.length === 0) return new Map();
    const until = Math.floor(Date.now() / HOUR) * HOUR - HOUR;
    // hourBucket no lleva zona horaria y guarda UTC: se compara en UTC sea cual
    // sea la zona de la sesion.
    const rows = await db.$queryRaw<
      {
        serviceId: string;
        probeId: string;
        median: number;
        mad: number;
        hours: number;
      }[]
    >`
      WITH sample AS (
        SELECT "serviceId", "probeId", ln(greatest("avgLatencyMs", 1)) AS value
        FROM "HourlyStat"
        WHERE "serviceId" = ANY(${serviceIds})
          AND "avgLatencyMs" IS NOT NULL
          AND "hourBucket" >= to_timestamp(${(until - WINDOW) / 1000}::float8) AT TIME ZONE 'UTC'
          AND "hourBucket" < to_timestamp(${until / 1000}::float8) AT TIME ZONE 'UTC'
      ), center AS (
        SELECT "serviceId", "probeId",
          percentile_cont(0.5) WITHIN GROUP (ORDER BY value) AS median
        FROM sample
        GROUP BY "serviceId", "probeId"
      )
      SELECT "serviceId", "probeId", median, count(*)::int AS hours,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY abs(value - median)) AS mad
      FROM sample JOIN center USING ("serviceId", "probeId")
      GROUP BY "serviceId", "probeId", median`;

    const baselines = new Map<string, LatencyBaseline>();
    for (const { serviceId, probeId, median, mad, hours } of rows) {
      const baseline = toBaseline(median, mad, hours);
      if (baseline) baselines.set(baselineKey(serviceId, probeId), baseline);
    }
    return baselines;
  }
}
