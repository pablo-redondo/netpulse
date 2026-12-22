import type { HourlyStat } from '#prisma/client';
import { latencyReference, mergeHourlyStats } from './merge-hourly-stats';

function stat(probeId: string, hour: number, latency: number | null, ok = 12) {
  return {
    id: `${probeId}-${hour}`,
    serviceId: 'svc',
    probeId,
    hourBucket: new Date(hour * 3_600_000),
    totalChecks: 12,
    successChecks: ok,
    latencyChecks: latency === null ? 0 : ok,
    avgLatencyMs: latency,
  } satisfies HourlyStat;
}

describe('latencyReference', () => {
  it('prefiere el servidor central a igualdad de cobertura', () => {
    expect(
      latencyReference([stat('casa', 0, 10), stat('central', 0, 90)]),
    ).toBe('central');
  });

  it('elige la sonda que mas horas cubre si el servidor ha estado dormido', () => {
    expect(
      latencyReference([
        stat('central', 0, 90),
        stat('casa', 0, 10),
        stat('casa', 1, 10),
        stat('casa', 2, 10),
      ]),
    ).toBe('casa');
  });

  it('no hay referencia si nadie ha medido latencia', () => {
    expect(latencyReference([stat('central', 0, null, 0)])).toBeNull();
  });
});

describe('mergeHourlyStats', () => {
  it('suma las comprobaciones pero no mezcla latencias de sitios distintos', () => {
    const [merged] = mergeHourlyStats([
      stat('central', 0, 90),
      stat('casa', 0, 10, 6),
    ]);
    expect(merged).toMatchObject({
      totalChecks: 24,
      successChecks: 18,
      latencyChecks: 12,
      avgLatencyMs: 90,
    });
  });

  it('deja la latencia vacia donde la referencia no midio, en orden', () => {
    const merged = mergeHourlyStats([
      stat('casa', 2, 10),
      stat('central', 1, 90),
      stat('casa', 0, 10),
      stat('casa', 1, 10),
    ]);
    expect(merged.map((row) => row.avgLatencyMs)).toEqual([10, 10, 10]);
    expect(merged.map((row) => row.totalChecks)).toEqual([12, 24, 12]);
  });

  it('no modifica las filas de entrada', () => {
    const input = [stat('central', 0, 90), stat('casa', 0, 10)];
    mergeHourlyStats(input);
    expect(input[0].totalChecks).toBe(12);
  });
});
