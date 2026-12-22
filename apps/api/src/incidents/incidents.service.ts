import { Injectable } from '@nestjs/common';
import type { Incident } from '@netpulse/shared-types';
import { incidentTransition } from '../consensus/consensus';
import { ConsensusService } from '../consensus/consensus.service';
import { PrismaService, TRANSACTION } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Incident as IncidentEntity } from '#prisma/client';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
// Identificador arbitrario del cerrojo de Postgres para evaluar incidentes.
const EVALUATION_LOCK = 7_041;

function toDto(
  incident: IncidentEntity & { service: { name: string } },
): Incident {
  return {
    id: incident.id,
    serviceId: incident.serviceId,
    serviceName: incident.service.name,
    startedAt: incident.startedAt.toISOString(),
    resolvedAt: incident.resolvedAt?.toISOString() ?? null,
    cause: incident.cause,
    confirmedBy: incident.confirmedBy,
    witnesses: incident.witnesses,
  };
}

function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}min`;
}

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly consensus: ConsensusService,
  ) {}

  /**
   * Compara el consenso actual con los incidentes abiertos y abre o cierra lo
   * que toque. Se llama cada vez que llega una ronda, venga de donde venga, y
   * repetirla sin novedades no hace nada.
   *
   * El cerrojo es de Postgres y no de memoria porque dos rondas pueden llegar a
   * la vez, tambien a dos procesos distintos durante un despliegue, y las dos
   * verian "no hay incidente abierto". Las alertas salen despues del commit:
   * una llamada HTTP lenta no debe retener el cerrojo.
   */
  async evaluate(): Promise<void> {
    const alerts = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${EVALUATION_LOCK}::bigint)`;

      const pending: string[] = [];
      const consensusByService = await this.consensus.getAll(tx);
      const services = await tx.monitoredService.findMany({
        where: { id: { in: [...consensusByService.keys()] } },
        select: {
          id: true,
          name: true,
          incidents: { where: { resolvedAt: null } },
        },
      });

      for (const { id, name, incidents } of services) {
        const consensus = consensusByService.get(id);
        if (!consensus) continue;
        const transition = incidentTransition(consensus, incidents.length > 0);

        if (transition === 'open') {
          const failing = consensus.votes.filter((vote) => !vote.success);
          const cause =
            failing.find((vote) => vote.errorMessage)?.errorMessage ?? null;
          const witnesses = consensus.votes.length;
          await tx.incident.create({
            data: {
              serviceId: id,
              cause,
              confirmedBy: failing.map((vote) => vote.probeName),
              witnesses,
            },
          });
          const quorum =
            witnesses > 1 ? ` (${failing.length} de ${witnesses} sondas)` : '';
          pending.push(
            `🔴 ${name} no responde${quorum}${cause ? `: ${cause}` : ''}`,
          );
        }

        if (transition === 'resolve') {
          const resolvedAt = new Date();
          await tx.incident.updateMany({
            where: { serviceId: id, resolvedAt: null },
            data: { resolvedAt },
          });
          const startedAt = Math.min(
            ...incidents.map((incident) => incident.startedAt.getTime()),
          );
          pending.push(
            `🟢 ${name} se ha recuperado (caída de ${formatDuration(resolvedAt.getTime() - startedAt)})`,
          );
        }
      }
      return pending;
    }, TRANSACTION);

    for (const alert of alerts) await this.notifications.sendAlert(alert);
  }

  async listForService(serviceId: string, limit = DEFAULT_LIMIT) {
    const incidents = await this.prisma.incident.findMany({
      where: { serviceId },
      include: { service: { select: { name: true } } },
      orderBy: { startedAt: 'desc' },
      take: Math.min(limit, MAX_LIMIT),
    });
    return incidents.map(toDto);
  }

  async listRecent(limit = DEFAULT_LIMIT) {
    const incidents = await this.prisma.incident.findMany({
      include: { service: { select: { name: true } } },
      orderBy: { startedAt: 'desc' },
      take: Math.min(limit, MAX_LIMIT),
    });
    return incidents.map(toDto);
  }
}
