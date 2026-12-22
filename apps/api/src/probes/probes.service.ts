import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type {
  AgentConfig,
  Probe,
  ServiceProbes,
  ServiceProbeSummary,
} from '@netpulse/shared-types';
import type { Probe as ProbeEntity } from '#prisma/client';
import { probeState } from '../consensus/consensus';
import { ConsensusService } from '../consensus/consensus.service';
import {
  CENTRAL_PROBE_ID,
  checkIntervalMs,
  heartbeatIntervalMs,
  silenceLimitMs,
} from '../consensus/intervals';
import { latencyReference } from '../history/merge-hourly-stats';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { baselineKey, BaselineService } from '../slowdowns/baseline.service';
import { ServicesService } from '../services/services.service';

// Un hash rapido basta porque el token son 32 bytes aleatorios: no hay
// diccionario que probar. bcrypt protege contraseñas elegidas por personas.
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toDto(probe: ProbeEntity): Probe {
  return {
    id: probe.id,
    name: probe.name,
    location: probe.location,
    isCentral: probe.id === CENTRAL_PROBE_ID,
    state: probeState(probe, silenceLimitMs(probe.id), Date.now()),
    lastSeenAt: probe.lastSeenAt?.toISOString() ?? null,
    createdAt: probe.createdAt.toISOString(),
  };
}

@Injectable()
export class ProbesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly services: ServicesService,
    private readonly consensus: ConsensusService,
    private readonly notifications: NotificationsService,
    private readonly baselines: BaselineService,
  ) {}

  async onModuleInit(): Promise<void> {
    const location = process.env.CENTRAL_PROBE_LOCATION;
    if (!location) return;
    // updateMany no lanza si la base de datos aun no tiene la fila.
    await this.prisma.probe
      .updateMany({ where: { id: CENTRAL_PROBE_ID }, data: { location } })
      .catch(() => undefined);
  }

  async list(): Promise<Probe[]> {
    const probes = await this.prisma.probe.findMany({
      where: { revokedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    return probes
      .map(toDto)
      .sort((a, b) => Number(b.isCentral) - Number(a.isCentral));
  }

  /**
   * Da de alta una sonda y devuelve su token, que no se puede volver a ver.
   * Repetir el nombre de una revocada la reactiva con un token nuevo, y asi
   * conserva su historico.
   */
  async register(
    name: string,
    location: string | null,
  ): Promise<{ id: string; name: string; token: string }> {
    const token = `np_${randomBytes(32).toString('base64url')}`;
    const tokenHash = hashToken(token);

    const existing = await this.prisma.probe.findUnique({ where: { name } });
    if (existing && (!existing.revokedAt || existing.id === CENTRAL_PROBE_ID)) {
      throw new ConflictException(`Ya hay una sonda llamada "${name}"`);
    }
    const probe = existing
      ? await this.prisma.probe.update({
          where: { id: existing.id },
          data: { tokenHash, location, revokedAt: null, lastSeenAt: null },
        })
      : await this.prisma.probe.create({ data: { name, location, tokenHash } });
    return { id: probe.id, name: probe.name, token };
  }

  /** El token deja de valer al momento. El historico de la sonda se conserva. */
  async revoke(id: string): Promise<void> {
    const { count } = await this.prisma.probe.updateMany({
      where: { id, revokedAt: null, NOT: { id: CENTRAL_PROBE_ID } },
      data: { revokedAt: new Date(), tokenHash: null },
    });
    if (count === 0) throw new NotFoundException(`Probe ${id} not found`);
    await this.prisma.vote.deleteMany({ where: { probeId: id } });
  }

  authenticate(token: string): Promise<ProbeEntity | null> {
    return this.prisma.probe.findFirst({
      where: { tokenHash: hashToken(token), revokedAt: null },
    });
  }

  async configFor(probe: ProbeEntity): Promise<AgentConfig> {
    const services = await this.services.findAllActive();
    return {
      probe: { id: probe.id, name: probe.name },
      checkIntervalMs: checkIntervalMs(),
      heartbeatIntervalMs: heartbeatIntervalMs(),
      services: services.map(({ id, name, type, target, expectedContent }) => ({
        id,
        name,
        type,
        target,
        expectedContent,
      })),
    };
  }

  /** Como ve un servicio cada sonda. */
  async forService(serviceId: string, hours: number): Promise<ServiceProbes> {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const [probes, consensus, votes, stats, baselines] = await Promise.all([
      this.list(),
      this.consensus.getForService(serviceId),
      this.prisma.vote.findMany({ where: { serviceId } }),
      this.prisma.hourlyStat.findMany({
        where: { serviceId, hourBucket: { gte: since } },
      }),
      this.baselines.load([serviceId]),
    ]);
    const reference = latencyReference(stats);

    return {
      consensus,
      probes: probes.map((probe): ServiceProbeSummary => {
        const own = stats.filter((stat) => stat.probeId === probe.id);
        const sum = (pick: (stat: (typeof own)[number]) => number) =>
          own.reduce((total, stat) => total + pick(stat), 0);
        const totalChecks = sum((stat) => stat.totalChecks);
        const successChecks = sum((stat) => stat.successChecks);
        const latencyChecks = sum((stat) => stat.latencyChecks);
        const vote = votes.find((item) => item.probeId === probe.id);
        return {
          probe,
          vote: vote
            ? {
                probeId: probe.id,
                probeName: probe.name,
                success: vote.success,
                latencyMs: vote.latencyMs,
                errorMessage: vote.errorMessage,
                measuredAt: vote.measuredAt.toISOString(),
              }
            : null,
          totalChecks,
          successChecks,
          uptimePercent:
            totalChecks > 0 ? (successChecks / totalChecks) * 100 : null,
          avgLatencyMs:
            latencyChecks > 0
              ? sum((stat) => (stat.avgLatencyMs ?? 0) * stat.latencyChecks) /
                latencyChecks
              : null,
          isLatencyReference: probe.id === reference,
          baseline: baselines.get(baselineKey(serviceId, probe.id)) ?? null,
        };
      }),
    };
  }

  /** Avisa una sola vez de cada sonda que ha dejado de dar señales. */
  async reportSilentProbes(): Promise<void> {
    const probes = await this.prisma.probe.findMany({
      where: {
        revokedAt: null,
        offlineSince: null,
        NOT: { id: CENTRAL_PROBE_ID },
      },
    });
    for (const probe of probes) {
      if (toDto(probe).state !== 'offline') continue;
      await this.prisma.probe.update({
        where: { id: probe.id },
        data: { offlineSince: probe.lastSeenAt },
      });
      await this.notifications.sendAlert(
        `⚪ La sonda "${probe.name}" ha dejado de dar señales y ya no vota`,
      );
    }
  }
}
