import { Injectable, NotFoundException } from '@nestjs/common';
import type { IncidentReport } from '@netpulse/shared-types';
import { CENTRAL_PROBE_ID, checkIntervalMs } from '../consensus/intervals';
import { PrismaService } from '../prisma/prisma.service';
import { toIncidentDto } from './incidents.service';

const MINUTE = 60_000;
/** Contexto que se enseña antes y despues de la caida. */
const LEAD = 60 * MINUTE;
const TAIL = 30 * MINUTE;
const MAX_SLOTS = 96;
/** Margen para considerar que dos caidas empezaron a la vez. */
const TOGETHER = 10 * MINUTE;

const iso = (date: Date | null | undefined) => date?.toISOString() ?? null;

const earliest = (dates: Date[]) =>
  dates.length > 0
    ? new Date(Math.min(...dates.map((date) => date.getTime())))
    : null;

/** Reconstruye una caida a partir de las comprobaciones guardadas. */
@Injectable()
export class IncidentReportService {
  constructor(private readonly prisma: PrismaService) {}

  async build(id: string): Promise<IncidentReport> {
    const incident = await this.prisma.incident.findUnique({
      where: { id },
      include: { service: true },
    });
    if (!incident) throw new NotFoundException(`Incident ${id} not found`);
    const { service, serviceId, startedAt, resolvedAt } = incident;
    const now = new Date();
    const end = resolvedAt ?? now;

    // Un fallo de la hora anterior puede ser de otra caida que ya se cerro.
    const previous = await this.prisma.incident.findFirst({
      where: { serviceId, resolvedAt: { lte: startedAt }, NOT: { id } },
      orderBy: { resolvedAt: 'desc' },
    });
    const searchFrom = new Date(
      Math.max(
        startedAt.getTime() - LEAD,
        previous?.resolvedAt?.getTime() ?? 0,
      ),
    );

    // Con un numero fijo de tramos, una caida de tres dias pesa lo mismo que
    // una de diez minutos.
    const rawFrom = startedAt.getTime() - LEAD;
    const to = Math.min(end.getTime() + TAIL, now.getTime());
    const slotMs = Math.max(
      checkIntervalMs(),
      Math.ceil((to - rawFrom) / MAX_SLOTS / MINUTE) * MINUTE,
    );
    const from = Math.floor(rawFrom / slotMs) * slotMs;

    const during = {
      serviceId,
      trusted: true,
      timestamp: { gte: searchFrom, lte: end },
    };
    const [slots, failures, related] = await Promise.all([
      this.loadSlots(serviceId, from, to, slotMs),
      this.prisma.checkResult.groupBy({
        by: ['probeId', 'errorMessage'],
        where: { ...during, success: false },
        _count: { _all: true },
        _min: { timestamp: true },
        _max: { timestamp: true },
      }),
      this.prisma.incident.findMany({
        where: {
          NOT: { serviceId },
          startedAt: {
            gte: new Date(startedAt.getTime() - TOGETHER),
            lte: new Date(startedAt.getTime() + TOGETHER),
          },
        },
        include: { service: { select: { name: true } } },
        orderBy: { startedAt: 'asc' },
      }),
    ]);

    const probes = await this.prisma.probe.findMany({
      where: {
        id: { in: [...new Set(slots.map((slot) => slot.probeId))] },
      },
      orderBy: { createdAt: 'asc' },
    });
    probes.sort(
      (a, b) =>
        Number(b.id === CENTRAL_PROBE_ID) - Number(a.id === CENTRAL_PROBE_ID),
    );

    const seen = await Promise.all(
      probes.map(async (probe) => {
        const own = failures.filter((failure) => failure.probeId === probe.id);
        const first = earliest(
          own.flatMap((item) => item._min.timestamp ?? []),
        );
        const last = own
          .flatMap((item) => item._max.timestamp ?? [])
          .sort((a, b) => b.getTime() - a.getTime())
          .at(0);
        const [before, after] = await Promise.all([
          first && this.nearestSuccess(serviceId, probe.id, 'before', first),
          last && this.nearestSuccess(serviceId, probe.id, 'after', last),
        ]);
        return { probe, first, last: last ?? null, before, after };
      }),
    );

    // El principio y el final los marcan las sondas que confirmaron la caida:
    // el fallo suelto de otra no la adelanta. Las antiguas no lo guardaban.
    const confirming = seen.filter(
      ({ probe, first }) =>
        first &&
        (incident.confirmedBy.length === 0 ||
          incident.confirmedBy.includes(probe.name)),
    );
    const opening = confirming
      .toSorted((a, b) => (a.first?.getTime() ?? 0) - (b.first?.getTime() ?? 0))
      .at(0);
    const closing = confirming
      .toSorted((a, b) => (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0))
      .at(0);

    const nameOf = new Map(probes.map((probe) => [probe.id, probe.name]));
    const errors = new Map<string, { count: number; probes: Set<string> }>();
    for (const { probeId, errorMessage, _count } of failures) {
      const message = errorMessage ?? 'Sin detalle';
      const entry = errors.get(message) ?? { count: 0, probes: new Set() };
      errors.set(message, entry);
      entry.count += _count._all;
      entry.probes.add(nameOf.get(probeId) ?? probeId);
    }

    return {
      incident: toIncidentDto(incident),
      service: {
        id: service.id,
        name: service.name,
        type: service.type,
        target: service.target,
      },
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
      slotMs,
      lanes: seen.map(({ probe, first, after }) => ({
        probeId: probe.id,
        probeName: probe.name,
        slots: slots
          .filter((slot) => slot.probeId === probe.id)
          .map(({ index, total, failed, discarded }) => ({
            index,
            total,
            failed,
            discarded,
          })),
        firstFailureAt: iso(first),
        recoveredAt: iso(after),
      })),
      lastSuccessAt: iso(opening?.before),
      firstFailureAt: iso(opening?.first),
      lastFailureAt: resolvedAt ? iso(closing?.last) : null,
      recoveredAt: resolvedAt ? iso(closing?.after) : null,
      errors: [...errors]
        .map(([message, { count, probes: by }]) => ({
          message,
          count,
          probes: [...by].sort(),
        }))
        .sort((a, b) => b.count - a.count),
      related: related.map(toIncidentDto),
    };
  }

  private async nearestSuccess(
    serviceId: string,
    probeId: string,
    side: 'before' | 'after',
    moment: Date,
  ): Promise<Date | null> {
    const check = await this.prisma.checkResult.findFirst({
      where: {
        serviceId,
        probeId,
        trusted: true,
        success: true,
        timestamp: side === 'before' ? { lt: moment } : { gt: moment },
      },
      orderBy: { timestamp: side === 'before' ? 'desc' : 'asc' },
      select: { timestamp: true },
    });
    return check?.timestamp ?? null;
  }

  private loadSlots(
    serviceId: string,
    from: number,
    to: number,
    slotMs: number,
  ) {
    // `timestamp` no lleva zona y guarda UTC, y extract(epoch) lo lee tal cual.
    return this.prisma.$queryRaw<
      {
        probeId: string;
        index: number;
        total: number;
        failed: number;
        discarded: number;
      }[]
    >`
      SELECT "probeId",
        floor((extract(epoch FROM "timestamp")::float8 - ${from / 1000}::float8) / ${slotMs / 1000}::float8)::int AS "index",
        count(*)::int AS total,
        (count(*) FILTER (WHERE trusted AND NOT success))::int AS failed,
        (count(*) FILTER (WHERE NOT trusted))::int AS discarded
      FROM "CheckResult"
      WHERE "serviceId" = ${serviceId}
        AND "timestamp" >= to_timestamp(${from / 1000}::float8) AT TIME ZONE 'UTC'
        AND "timestamp" <= to_timestamp(${to / 1000}::float8) AT TIME ZONE 'UTC'
      GROUP BY 1, 2
      ORDER BY 1, 2`;
  }
}
