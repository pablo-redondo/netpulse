import { Injectable } from '@nestjs/common';
import type { AgentReceipt } from '@netpulse/shared-types';
import type { CheckOutcome } from '@netpulse/checks';
import type { Prisma } from '#prisma/client';
import { isBlindRound } from '../consensus/consensus';
import {
  accumulateHourlyStat,
  type HourlyStatAccumulator,
} from '../history/hourly-stat.util';
import { IncidentsService } from '../incidents/incidents.service';
import { SlowdownsService } from '../slowdowns/slowdowns.service';
import { PrismaService, TRANSACTION } from '../prisma/prisma.service';

export interface Round {
  id: string;
  measuredAt: Date;
  checks: ({ serviceId: string } & CheckOutcome)[];
}

function startOfHour(date: Date): Date {
  const truncated = new Date(date);
  truncated.setUTCMinutes(0, 0, 0);
  return truncated;
}

/**
 * Unica puerta de entrada de resultados, para el servidor y para los agentes.
 *
 * Es idempotente: si un agente reenvia una ronda porque no le llego la
 * respuesta, la restriccion unica (sonda, ronda, servicio) descarta lo repetido
 * y los agregados solo suman las filas que de verdad se han insertado.
 */
@Injectable()
export class RoundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly incidents: IncidentsService,
    private readonly slowdowns: SlowdownsService,
  ) {}

  async record(probeId: string, rounds: Round[]): Promise<AgentReceipt> {
    const receipt = await this.prisma.$transaction(async (tx) => {
      // Bloquea la fila de la sonda: dos entregas simultaneas de la misma se
      // ponen en cola, y leer-sumar-escribir sobre HourlyStat es seguro.
      await tx.$queryRaw`SELECT "id" FROM "Probe" WHERE "id" = ${probeId} FOR UPDATE`;

      const known = new Set(
        (await tx.monitoredService.findMany({ select: { id: true } })).map(
          (service) => service.id,
        ),
      );
      const rows = rounds.flatMap((round) => {
        const trusted = !isBlindRound(round.checks);
        return round.checks
          .filter((check) => known.has(check.serviceId))
          .map(({ certExpiresAt = null, details = null, ...check }) => ({
            ...check,
            certExpiresAt,
            details,
            probeId,
            roundId: round.id,
            timestamp: round.measuredAt,
            trusted,
          }));
      });
      const inserted = await tx.checkResult.createManyAndReturn({
        data: rows,
        skipDuplicates: true,
      });

      const trusted = inserted.filter((row) => row.trusted);
      await this.foldHourlyStats(tx, probeId, trusted);
      await this.updateVotes(tx, probeId, trusted);
      await this.touchProbe(tx, probeId, rounds);

      const total = rounds.reduce((sum, round) => sum + round.checks.length, 0);
      return {
        accepted: inserted.length,
        duplicates: rows.length - inserted.length,
        ignored: total - rows.length,
      };
    }, TRANSACTION);

    // Tambien si todo eran duplicados: puede que el intento anterior guardase
    // la ronda y se cortara justo antes de evaluar.
    await this.incidents.evaluate();
    await this.slowdowns.evaluate();
    return receipt;
  }

  // Borrar e insertar en bloque en vez de un upsert por fila: el numero de
  // consultas no depende de cuantas horas de retraso traiga el agente.
  private async foldHourlyStats(
    tx: Prisma.TransactionClient,
    probeId: string,
    rows: {
      serviceId: string;
      timestamp: Date;
      success: boolean;
      latencyMs: number | null;
    }[],
  ): Promise<void> {
    if (rows.length === 0) return;
    const hours = [
      ...new Set(rows.map((row) => startOfHour(row.timestamp).getTime())),
    ].map((time) => new Date(time));
    const where = {
      probeId,
      hourBucket: { in: hours },
      serviceId: { in: [...new Set(rows.map((row) => row.serviceId))] },
    };

    const stats = new Map<
      string,
      HourlyStatAccumulator & { serviceId: string; hourBucket: Date }
    >();
    const key = (serviceId: string, hour: Date) =>
      `${serviceId}|${hour.getTime()}`;
    for (const stat of await tx.hourlyStat.findMany({ where })) {
      stats.set(key(stat.serviceId, stat.hourBucket), stat);
    }
    for (const row of rows) {
      const hourBucket = startOfHour(row.timestamp);
      const id = key(row.serviceId, hourBucket);
      stats.set(id, {
        serviceId: row.serviceId,
        hourBucket,
        ...accumulateHourlyStat(stats.get(id) ?? null, row),
      });
    }

    await tx.hourlyStat.deleteMany({ where });
    await tx.hourlyStat.createMany({
      data: [...stats.values()].map((stat) => ({ ...stat, probeId })),
    });
  }

  private async updateVotes(
    tx: Prisma.TransactionClient,
    probeId: string,
    rows: {
      serviceId: string;
      timestamp: Date;
      success: boolean;
      latencyMs: number | null;
      errorMessage: string | null;
    }[],
  ): Promise<void> {
    const current = await tx.vote.findMany({ where: { probeId } });
    const measuredAt = new Map(
      current.map((vote) => [vote.serviceId, vote.measuredAt.getTime()]),
    );
    const newer = new Map<string, Prisma.VoteCreateManyInput>();
    for (const row of rows) {
      // Lo que llega con retraso no puede pisar un voto mas reciente.
      if (row.timestamp.getTime() <= (measuredAt.get(row.serviceId) ?? 0)) {
        continue;
      }
      measuredAt.set(row.serviceId, row.timestamp.getTime());
      newer.set(row.serviceId, {
        probeId,
        serviceId: row.serviceId,
        success: row.success,
        latencyMs: row.latencyMs,
        errorMessage: row.errorMessage,
        measuredAt: row.timestamp,
      });
    }
    if (newer.size === 0) return;
    await tx.vote.deleteMany({
      where: { probeId, serviceId: { in: [...newer.keys()] } },
    });
    await tx.vote.createMany({ data: [...newer.values()] });
  }

  private async touchProbe(
    tx: Prisma.TransactionClient,
    probeId: string,
    rounds: Round[],
  ): Promise<void> {
    const probe = await tx.probe.findUniqueOrThrow({ where: { id: probeId } });
    const last = rounds.reduce<Round | null>(
      (latest, round) =>
        !latest || round.measuredAt > latest.measuredAt ? round : latest,
      null,
    );
    const isNewer =
      last && (!probe.lastRoundAt || last.measuredAt > probe.lastRoundAt);
    await tx.probe.update({
      where: { id: probeId },
      data: {
        lastSeenAt: new Date(),
        offlineSince: null,
        ...(isNewer && {
          lastRoundAt: last.measuredAt,
          blind: isBlindRound(last.checks),
        }),
      },
    });
  }
}
