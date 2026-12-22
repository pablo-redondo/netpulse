import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const DAY = 24 * 60 * 60 * 1000;
export const RETENTION_DAYS = 90;
/** Alrededor de cada caida se conserva todo, para que su informe siga entero. */
const INCIDENT_MARGIN_DAYS = 1;
/** Por tandas cortas: un borrado enorme bloquearia la base de datos. */
const BATCH = 5_000;
const MAX_BATCHES = 20;

/**
 * Borra las comprobaciones sueltas antiguas. `HourlyStat` no se toca, asi que
 * disponibilidad y graficas no cambian.
 */
@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);
  private lastRunAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  /** Una vez al dia como mucho. Nunca rechaza: medir importa mas que limpiar. */
  async purgeIfDue(now = Date.now()): Promise<void> {
    if (now - this.lastRunAt < DAY) return;
    this.lastRunAt = now;
    try {
      const deleted = await this.purge(new Date(now));
      if (deleted > 0) {
        this.logger.log(`Borradas ${deleted} comprobaciones antiguas`);
      }
    } catch (error) {
      this.logger.error(
        `No se pudieron borrar las comprobaciones antiguas: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async purge(now = new Date(), batch = BATCH): Promise<number> {
    const cutoff = new Date(now.getTime() - RETENTION_DAYS * DAY).toISOString();
    let deleted = 0;
    // Lo que no quepa en estas tandas queda para el dia siguiente.
    for (let i = 0; i < MAX_BATCHES; i++) {
      const count = await this.prisma.$executeRaw`
        DELETE FROM "CheckResult" WHERE id IN (
          SELECT c.id
          FROM "MonitoredService" s
          JOIN "CheckResult" c ON c."serviceId" = s.id
          WHERE c."timestamp" < ${cutoff}::timestamptz AT TIME ZONE 'UTC'
            AND NOT EXISTS (
              SELECT 1 FROM "Incident" i
              WHERE i."serviceId" = c."serviceId"
                AND c."timestamp" >= i."startedAt" - make_interval(days => ${INCIDENT_MARGIN_DAYS}::int)
                AND (i."resolvedAt" IS NULL
                  OR c."timestamp" <= i."resolvedAt" + make_interval(days => ${INCIDENT_MARGIN_DAYS}::int))
            )
          LIMIT ${batch}
        )`;
      deleted += count;
      if (count < batch) break;
    }
    return deleted;
  }
}
