import { Injectable } from '@nestjs/common';
import type { Consensus, Slowdown } from '@netpulse/shared-types';
import type { Prisma, Slowdown as SlowdownEntity } from '#prisma/client';
import { isBlindRound } from '../consensus/consensus';
import { ConsensusService } from '../consensus/consensus.service';
import { checkIntervalMs } from '../consensus/intervals';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, TRANSACTION } from '../prisma/prisma.service';
import { baselineKey, BaselineService } from './baseline.service';
import {
  judge,
  middle,
  type Pace,
  RECENT_CHECKS,
  slowdownTransition,
} from './pace';

// Distinto del cerrojo de los incidentes: no tienen por que esperarse.
const EVALUATION_LOCK = 7_042;

interface Opinion {
  serviceId: string;
  probeId: string;
  probeName: string;
  pace: Pace;
  latencyMs: number;
  typicalMs: number;
  since: Date;
}

const WITH_NAME = { service: { select: { name: true } } };

function toDto(
  slowdown: SlowdownEntity & { service: { name: string } },
): Slowdown {
  return {
    id: slowdown.id,
    serviceId: slowdown.serviceId,
    serviceName: slowdown.service.name,
    startedAt: slowdown.startedAt.toISOString(),
    endedAt: slowdown.endedAt?.toISOString() ?? null,
    typicalMs: slowdown.typicalMs,
    peakMs: slowdown.peakMs,
    confirmedBy: slowdown.confirmedBy,
    witnesses: slowdown.witnesses,
  };
}

/** Detecta servicios que responden, pero mucho mas lento que de costumbre. */
@Injectable()
export class SlowdownsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consensus: ConsensusService,
    private readonly baselines: BaselineService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Mismo esquema que IncidentsService.evaluate, que se ejecuta justo antes. */
  async evaluate(): Promise<void> {
    const alerts = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${EVALUATION_LOCK}::bigint)`;

      const pending: string[] = [];
      const consensusByService = await this.consensus.getAll(tx);
      const opinions = await this.collectOpinions(tx, consensusByService);
      const services = await tx.monitoredService.findMany({
        where: { id: { in: [...consensusByService.keys()] } },
        select: {
          id: true,
          name: true,
          slowdowns: { where: { endedAt: null } },
        },
      });

      for (const { id, name, slowdowns } of services) {
        const open = slowdowns.at(0);
        const isDown = consensusByService.get(id)?.state === 'down';
        const own = opinions.get(id) ?? [];
        const transition = slowdownTransition(
          own.map((opinion) => opinion.pace),
          open !== undefined,
        );
        // La sonda que peor lo ve, en proporcion a lo que es normal para ella.
        const worst = own
          .filter((opinion) => opinion.pace === 'slow')
          .sort((a, b) => b.latencyMs / b.typicalMs - a.latencyMs / a.typicalMs)
          .at(0);

        if (open && (isDown || transition === 'close')) {
          await tx.slowdown.update({
            where: { id: open.id },
            data: { endedAt: new Date() },
          });
          // Si se ha caido, de eso ya avisa el incidente.
          if (!isDown) pending.push(`🟢 ${name} ha vuelto a su ritmo normal`);
        } else if (open && worst) {
          if (
            worst.latencyMs / worst.typicalMs >
            open.peakMs / open.typicalMs
          ) {
            await tx.slowdown.update({
              where: { id: open.id },
              data: { peakMs: worst.latencyMs, typicalMs: worst.typicalMs },
            });
          }
        } else if (transition === 'open' && !isDown && worst) {
          const slow = own.filter((opinion) => opinion.pace === 'slow');
          await tx.slowdown.create({
            data: {
              serviceId: id,
              startedAt: new Date(
                Math.min(...slow.map((opinion) => opinion.since.getTime())),
              ),
              typicalMs: worst.typicalMs,
              peakMs: worst.latencyMs,
              confirmedBy: slow.map((opinion) => opinion.probeName),
              witnesses: own.length,
            },
          });
          const quorum =
            own.length > 1 ? ` (${slow.length} de ${own.length} sondas)` : '';
          pending.push(
            `🟡 ${name} va lento${quorum}: ${Math.round(worst.latencyMs)} ms, cuando lo normal son ${Math.round(worst.typicalMs)} ms`,
          );
        }
      }
      return pending;
    }, TRANSACTION);

    for (const alert of alerts) await this.notifications.sendAlert(alert);
  }

  /** Que opina de cada servicio cada sonda con voto e historico suficiente. */
  private async collectOpinions(
    tx: Prisma.TransactionClient,
    consensusByService: Map<string, Consensus>,
  ): Promise<Map<string, Opinion[]>> {
    const voters = [...consensusByService].flatMap(([serviceId, { votes }]) =>
      votes.map((vote) => ({
        serviceId,
        probeId: vote.probeId,
        probeName: vote.probeName,
        measuredAt: new Date(vote.measuredAt).getTime(),
      })),
    );
    if (voters.length === 0) return new Map();
    const serviceIds = [...consensusByService.keys()];
    const baselines = await this.baselines.load(serviceIds, tx);

    // Las medidas tienen que ser seguidas de verdad: si el servidor ha dormido,
    // la de esta mañana no dice nada de como va ahora. Un agente entrega cada
    // hora, asi que "ahora" es el momento de su ultima medida.
    const span = (RECENT_CHECKS + 1) * checkIntervalMs();
    const oldest = Math.min(...voters.map((voter) => voter.measuredAt)) - span;
    const checks = await tx.checkResult.findMany({
      where: {
        serviceId: { in: serviceIds },
        timestamp: { gte: new Date(oldest) },
        trusted: true,
      },
      orderBy: { timestamp: 'desc' },
      select: {
        serviceId: true,
        probeId: true,
        timestamp: true,
        success: true,
        latencyMs: true,
      },
    });
    const byKey = new Map<string, typeof checks>();
    for (const check of checks) {
      const key = baselineKey(check.serviceId, check.probeId);
      const list = byKey.get(key);
      if (!list) byKey.set(key, [check]);
      else if (list.length < RECENT_CHECKS) list.push(check);
    }

    const byProbe = new Map<string, Opinion[]>();
    for (const { serviceId, probeId, probeName, measuredAt } of voters) {
      const key = baselineKey(serviceId, probeId);
      const baseline = baselines.get(key);
      const recent = (byKey.get(key) ?? []).filter(
        (check) =>
          check.success && check.timestamp.getTime() >= measuredAt - span,
      );
      const latencies = recent.flatMap((check) => check.latencyMs ?? []);
      if (!baseline || latencies.length < RECENT_CHECKS) continue;
      const list = byProbe.get(probeId) ?? [];
      byProbe.set(probeId, list);
      list.push({
        serviceId,
        probeId,
        probeName,
        pace: judge(latencies, baseline),
        latencyMs: middle(latencies),
        typicalMs: baseline.typicalMs,
        since: recent[recent.length - 1].timestamp,
      });
    }

    const byService = new Map<string, Opinion[]>();
    for (const opinions of byProbe.values()) {
      // Si a una sonda le va lento casi todo, la lenta es su conexion.
      if (
        isBlindRound(opinions.map(({ pace }) => ({ success: pace !== 'slow' })))
      ) {
        continue;
      }
      for (const opinion of opinions) {
        const list = byService.get(opinion.serviceId) ?? [];
        byService.set(opinion.serviceId, list);
        list.push(opinion);
      }
    }
    return byService;
  }

  async listOpen(): Promise<Slowdown[]> {
    const slowdowns = await this.prisma.slowdown.findMany({
      where: { endedAt: null },
      include: WITH_NAME,
    });
    return slowdowns.map(toDto);
  }

  async list(limit: number, serviceId?: string): Promise<Slowdown[]> {
    const slowdowns = await this.prisma.slowdown.findMany({
      where: { serviceId },
      include: WITH_NAME,
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
    return slowdowns.map(toDto);
  }
}
