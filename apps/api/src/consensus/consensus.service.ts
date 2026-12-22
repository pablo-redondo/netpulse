import { Injectable } from '@nestjs/common';
import type { Consensus, ProbeVote } from '@netpulse/shared-types';
import type { Prisma } from '#prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { decide, probeState } from './consensus';
import { CENTRAL_PROBE_ID, silenceLimitMs } from './intervals';

@Injectable()
export class ConsensusService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Consenso actual de cada servicio con votos. Una sonda que ha dado señales
   * hace poco sigue avalando su ultimo voto aunque sea de hace un rato, porque
   * los cambios los envia al momento.
   */
  async getAll(
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Map<string, Consensus>> {
    const votes = await db.vote.findMany({
      where: { probe: { revokedAt: null }, service: { isActive: true } },
      include: {
        probe: { select: { name: true, lastSeenAt: true, blind: true } },
      },
      orderBy: { probe: { createdAt: 'asc' } },
    });

    const now = Date.now();
    const byService = new Map<string, ProbeVote[]>();
    for (const vote of votes) {
      const list = byService.get(vote.serviceId) ?? [];
      byService.set(vote.serviceId, list);
      const state = probeState(vote.probe, silenceLimitMs(vote.probeId), now);
      if (state !== 'online') continue;
      const dto: ProbeVote = {
        probeId: vote.probeId,
        probeName: vote.probe.name,
        success: vote.success,
        latencyMs: vote.latencyMs,
        errorMessage: vote.errorMessage,
        measuredAt: vote.measuredAt.toISOString(),
      };
      if (vote.probeId === CENTRAL_PROBE_ID) list.unshift(dto);
      else list.push(dto);
    }
    return new Map([...byService].map(([id, list]) => [id, decide(list)]));
  }

  async getForService(serviceId: string): Promise<Consensus> {
    return (await this.getAll()).get(serviceId) ?? decide([]);
  }
}
