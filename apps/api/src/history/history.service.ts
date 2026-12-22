import { Injectable } from '@nestjs/common';
import type {
  CheckResult,
  Consensus,
  HourlyStat,
  UptimeSummary,
} from '@netpulse/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CheckResult as CheckResultEntity,
  HourlyStat as HourlyStatEntity,
} from '#prisma/client';
import { mergeHourlyStats } from './merge-hourly-stats';

function toCheckResultDto(result: CheckResultEntity): CheckResult {
  return {
    id: result.id,
    serviceId: result.serviceId,
    probeId: result.probeId,
    timestamp: result.timestamp.toISOString(),
    success: result.success,
    latencyMs: result.latencyMs,
    statusCode: result.statusCode,
    errorMessage: result.errorMessage,
    certExpiresAt: result.certExpiresAt?.toISOString() ?? null,
    details: result.details,
    trusted: result.trusted,
  };
}

function toHourlyStatDto(stat: HourlyStatEntity): HourlyStat {
  return {
    id: stat.id,
    serviceId: stat.serviceId,
    hourBucket: stat.hourBucket.toISOString(),
    totalChecks: stat.totalChecks,
    successChecks: stat.successChecks,
    latencyChecks: stat.latencyChecks,
    avgLatencyMs: stat.avgLatencyMs,
  };
}

@Injectable()
export class HistoryService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Ultimo resultado que representa al servicio: el mas reciente que coincide
   * con lo que ha decidido el consenso. Sin esto, el panel enseñaria el estado
   * de la ultima sonda en hablar, tenga razon o no.
   */
  async getLatestResult(
    serviceId: string,
    consensus: Consensus,
  ): Promise<CheckResult | null> {
    const voter = consensus.votes.find(
      (vote) => vote.success === (consensus.state !== 'down'),
    );
    const result = await this.prisma.checkResult.findFirst({
      where: { serviceId, trusted: true, probeId: voter?.probeId },
      orderBy: { timestamp: 'desc' },
    });
    return result ? toCheckResultDto(result) : null;
  }

  // Detalle reciente sobre CheckResult en crudo: es la unica vista donde se
  // ve el errorMessage de cada fallo. Acotado por limit para no crecer con
  // el historico.
  async getRecentResults(
    serviceId: string,
    limit: number,
  ): Promise<CheckResult[]> {
    const results = await this.prisma.checkResult.findMany({
      where: { serviceId },
      orderBy: { timestamp: 'desc' },
      take: limit,
    });
    return results.map(toCheckResultDto);
  }

  // Agrega sobre HourlyStat (no CheckResult) para calcular el uptime sin
  // escanear cada comprobacion individual.
  async getUptime(serviceId: string, hours: number): Promise<UptimeSummary> {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const { _sum } = await this.prisma.hourlyStat.aggregate({
      where: { serviceId, hourBucket: { gte: since } },
      _sum: { totalChecks: true, successChecks: true },
    });

    const totalChecks = _sum.totalChecks ?? 0;
    const successChecks = _sum.successChecks ?? 0;
    const uptimePercent =
      totalChecks > 0 ? (successChecks / totalChecks) * 100 : null;

    return { serviceId, hours, totalChecks, successChecks, uptimePercent };
  }

  async getLatencyHistory(
    serviceId: string,
    hours: number,
  ): Promise<HourlyStat[]> {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const stats = await this.prisma.hourlyStat.findMany({
      where: { serviceId, hourBucket: { gte: since } },
      orderBy: { hourBucket: 'asc' },
    });
    return mergeHourlyStats(stats).map(toHourlyStatDto);
  }
}
