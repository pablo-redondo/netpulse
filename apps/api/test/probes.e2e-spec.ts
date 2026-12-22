import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CheckRunner } from '@netpulse/checks';
import type {
  AgentCheck,
  AgentConfig,
  AgentReceipt,
  Consensus,
  IncidentReport,
  Probe,
  ServiceProbes,
  Slowdown,
} from '@netpulse/shared-types';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { NotificationsService } from '../src/notifications/notifications.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RoundsService } from '../src/probes/rounds.service';
import { RetentionService } from '../src/retention/retention.service';

// Contra un Postgres real: la idempotencia y los cerrojos son garantias de la
// base de datos, y con mocks solo se estaria comprobando el mock.
//
// Borra los datos, asi que solo acepta una base local cuyo nombre acabe en
// _test: con la de desarrollo se llevaria por delante lo que hubiera.
const SECRET = 'secreto-de-prueba';
const MINUTE = 60_000;

describe('Sondas (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let services: string[];
  const sendAlert = jest.fn().mockResolvedValue(undefined);

  const http = () => request(app.getHttpServer());

  async function register(name: string) {
    const response = await http()
      .post('/admin/probes')
      .set('Authorization', `Bearer ${SECRET}`)
      .send({ name, location: 'Pruebas' })
      .expect(201);
    return response.body as { id: string; token: string };
  }

  // Una ronda por todo el catalogo en la que solo fallan los indicados.
  function round(failing: string[] = [], minutesAgo = 1, latencyMs = 20) {
    return {
      id: randomUUID(),
      measuredAt: new Date(Date.now() - minutesAgo * MINUTE).toISOString(),
      checks: services.map((serviceId): AgentCheck => ({
        serviceId,
        success: !failing.includes(serviceId),
        latencyMs: failing.includes(serviceId) ? null : latencyMs,
        statusCode: null,
        errorMessage: failing.includes(serviceId) ? 'timeout' : null,
        certExpiresAt: null,
        details: null,
      })),
    };
  }

  async function send(token: string, ...rounds: ReturnType<typeof round>[]) {
    const response = await http()
      .post('/agent/rounds')
      .set('Authorization', `Bearer ${token}`)
      .send({ rounds })
      .expect(200);
    return response.body as AgentReceipt;
  }

  function sendCentral(failing: string[] = []) {
    const { id, measuredAt, checks } = round(failing);
    return app.get(RoundsService).record('central', [
      {
        id,
        measuredAt: new Date(measuredAt),
        checks: checks.map((check) => ({ ...check, certExpiresAt: null })),
      },
    ]);
  }

  async function consensusOf(id: string): Promise<Consensus> {
    const response = await http().get(`/services/${id}/probes`).expect(200);
    return (response.body as ServiceProbes).consensus;
  }

  beforeAll(async () => {
    const { hostname, pathname } = new URL(process.env.DATABASE_URL ?? '');
    if (
      !['localhost', '127.0.0.1'].includes(hostname) ||
      !pathname.endsWith('_test')
    ) {
      throw new Error(
        `Estos tests borran datos; me niego contra ${hostname}${pathname}`,
      );
    }
    process.env.SEED_SECRET = SECRET;
    process.env.CHECK_INTERVAL_MS = String(60 * MINUTE);

    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CheckRunner)
      .useValue({ execute: jest.fn() })
      .overrideProvider(NotificationsService)
      .useValue({ sendAlert })
      .compile();
    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
    await prisma.monitoredService.deleteMany();
    await app.init();
  });

  beforeEach(async () => {
    await prisma.monitoredService.deleteMany();
    await prisma.probe.deleteMany({ where: { NOT: { id: 'central' } } });
    await prisma.probe.update({
      where: { id: 'central' },
      data: { lastSeenAt: null, lastRoundAt: null, blind: false },
    });
    const created = await prisma.monitoredService.createManyAndReturn({
      data: Array.from({ length: 6 }, (_, i) => ({
        name: `Servicio ${i}`,
        type: 'HTTP' as const,
        target: `https://servicio-${i}.test`,
      })),
    });
    services = created.map((service) => service.id);
    sendAlert.mockClear();
  });

  afterAll(async () => {
    await prisma.monitoredService.deleteMany();
    await prisma.probe.deleteMany({ where: { NOT: { id: 'central' } } });
    await app.close();
  });

  describe('credenciales', () => {
    it('sin token, con uno inventado o con el de administrador no se entra', async () => {
      await http().get('/agent/config').expect(401);
      for (const token of ['np_inventado', SECRET]) {
        await http()
          .get('/agent/config')
          .set('Authorization', `Bearer ${token}`)
          .expect(401);
      }
    });

    it('un agente no puede registrar ni revocar sondas', async () => {
      const { id, token } = await register('Casa');
      await http()
        .post('/admin/probes')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Intrusa' })
        .expect(401);
      await http()
        .delete(`/admin/probes/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });

    it('el token no se guarda ni se vuelve a enseñar', async () => {
      const { token } = await register('Casa');
      const list = await http().get('/probes').expect(200);
      expect(JSON.stringify(list.body)).not.toContain('token');
      const stored = await prisma.probe.findMany();
      expect(JSON.stringify(stored)).not.toContain(token);
    });

    it('revocar corta el acceso al momento y retira su voto', async () => {
      const { id, token } = await register('Casa');
      await send(token, round([services[0]]));
      expect((await consensusOf(services[0])).state).toBe('down');

      await http()
        .delete(`/admin/probes/${id}`)
        .set('Authorization', `Bearer ${SECRET}`)
        .expect(204);

      await http()
        .get('/agent/config')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
      expect((await consensusOf(services[0])).state).toBe('unknown');
    });

    it('un nombre en uso da 409; el de una revocada se reactiva', async () => {
      const first = await register('Casa');
      const admin = () =>
        http()
          .post('/admin/probes')
          .set('Authorization', `Bearer ${SECRET}`)
          .send({ name: 'Casa' });
      await admin().expect(409);
      await http()
        .delete(`/admin/probes/${first.id}`)
        .set('Authorization', `Bearer ${SECRET}`)
        .expect(204);
      const again = (await admin().expect(201)).body as typeof first;
      expect(again.id).toBe(first.id);
      expect(again.token).not.toBe(first.token);
    });

    it('la sonda central no se puede revocar', async () => {
      await http()
        .delete('/admin/probes/central')
        .set('Authorization', `Bearer ${SECRET}`)
        .expect(404);
    });
  });

  describe('entrega de rondas', () => {
    it('reparte el catalogo activo', async () => {
      const { token } = await register('Casa');
      await prisma.monitoredService.update({
        where: { id: services[0] },
        data: { isActive: false },
      });
      const response = await http()
        .get('/agent/config')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const config = response.body as AgentConfig;
      expect(config.services.map((service) => service.id).sort()).toEqual(
        services.slice(1).sort(),
      );
    });

    it('reenviar la misma ronda no la cuenta dos veces', async () => {
      const { token } = await register('Casa');
      const repeated = round();

      expect(await send(token, repeated)).toEqual({
        accepted: 6,
        duplicates: 0,
        ignored: 0,
      });
      expect(await send(token, repeated)).toEqual({
        accepted: 0,
        duplicates: 6,
        ignored: 0,
      });

      const stats = await prisma.hourlyStat.findMany();
      expect(stats.map((stat) => stat.totalChecks)).toEqual(Array(6).fill(1));
    });

    it('el mismo envio llegando varias veces a la vez cuenta una', async () => {
      const { token } = await register('Casa');
      const repeated = round();

      const receipts = await Promise.all(
        Array.from({ length: 5 }, () => send(token, repeated)),
      );

      expect(receipts.reduce((sum, r) => sum + r.accepted, 0)).toBe(6);
      const { _sum } = await prisma.hourlyStat.aggregate({
        _sum: { totalChecks: true },
      });
      expect(_sum.totalChecks).toBe(6);
    });

    it('rondas distintas en paralelo no se pisan los agregados', async () => {
      const { token } = await register('Casa');
      const now = Date.now();
      const sameHour = new Date(now - (now % (60 * MINUTE)));
      const rounds = Array.from({ length: 8 }, (_, i) => ({
        ...round([], 1, 10 * (i + 1)),
        measuredAt: new Date(sameHour.getTime() - i - 1).toISOString(),
      }));

      await Promise.all(rounds.map((item) => send(token, item)));

      const stats = await prisma.hourlyStat.findMany();
      expect(stats).toHaveLength(6);
      for (const stat of stats) {
        expect(stat.totalChecks).toBe(8);
        expect(stat.avgLatencyMs).toBeCloseTo(45);
      }
    });

    it('una ronda atrasada entra en el historico pero no cambia el voto', async () => {
      const { token } = await register('Casa');
      await send(token, round([], 1));
      await send(token, round([services[0]], 180));

      expect((await consensusOf(services[0])).state).toBe('up');
      expect(await prisma.incident.count()).toBe(0);
      expect(
        await prisma.hourlyStat.count({ where: { serviceId: services[0] } }),
      ).toBe(2);
    });

    it('ignora los servicios que ya no existen', async () => {
      const { token } = await register('Casa');
      const item = round();
      item.checks[0].serviceId = 'borrado';
      expect(await send(token, item)).toEqual({
        accepted: 5,
        duplicates: 0,
        ignored: 1,
      });
    });
  });

  describe('consenso', () => {
    it('el fallo de una sola sonda de tres no abre incidente', async () => {
      const [casa, vps] = [await register('Casa'), await register('VPS')];
      await sendCentral();
      await send(vps.token, round());
      await send(casa.token, round([services[0]]));

      expect((await consensusOf(services[0])).state).toBe('split');
      expect(await prisma.incident.count()).toBe(0);
      expect(sendAlert).not.toHaveBeenCalled();
    });

    it('dos de tres lo confirman, y se cierra cuando la mayoria lo recupera', async () => {
      const [casa, vps] = [await register('Casa'), await register('VPS')];
      await sendCentral();
      await send(vps.token, round([services[0]], 2));
      // Aqui hay empate entre central y VPS: aun no se puede afirmar nada.
      expect(await prisma.incident.count()).toBe(0);
      await send(casa.token, round([services[0]], 2));

      const incident = await prisma.incident.findFirstOrThrow();
      expect(incident.confirmedBy.sort()).toEqual(['Casa', 'VPS']);
      expect(incident.witnesses).toBe(3);
      expect(sendAlert).toHaveBeenCalledTimes(1);
      expect(sendAlert).toHaveBeenLastCalledWith(
        expect.stringContaining('2 de 3 sondas'),
      );

      await send(casa.token, round());
      const closed = await prisma.incident.findFirstOrThrow();
      expect(closed.resolvedAt).not.toBeNull();
      expect(sendAlert).toHaveBeenCalledTimes(2);
    });

    it('varias rondas simultaneas abren un solo incidente', async () => {
      const probes = await Promise.all(
        ['A', 'B', 'C', 'D'].map((name) => register(name)),
      );
      await Promise.all(
        probes.map(({ token }) => send(token, round([services[0]]))),
      );
      expect(await prisma.incident.count()).toBe(1);
      expect(sendAlert).toHaveBeenCalledTimes(1);
    });

    it('una sonda sin red no tumba nada ni ensucia la disponibilidad', async () => {
      const { token } = await register('Casa');
      await send(token, round(services));

      expect(await prisma.incident.count()).toBe(0);
      expect(await prisma.hourlyStat.count()).toBe(0);
      expect(await prisma.checkResult.count()).toBe(6);
      const list = (await http().get('/probes')).body as Probe[];
      expect(list.find((probe) => probe.name === 'Casa')?.state).toBe('blind');

      await send(token, round([], 0));
      expect((await consensusOf(services[0])).state).toBe('up');
    });

    it('una sonda que lleva demasiado callada deja de votar', async () => {
      const { id, token } = await register('Casa');
      await send(token, round());
      await sendCentral([services[0]]);
      expect((await consensusOf(services[0])).state).toBe('split');

      await prisma.probe.update({
        where: { id },
        data: { lastSeenAt: new Date(Date.now() - 91 * MINUTE) },
      });
      expect(await consensusOf(services[0])).toMatchObject({
        state: 'down',
        votes: [{ probeId: 'central' }],
      });
    });
  });

  describe('ralentizaciones', () => {
    // Dos dias de historico a 20 ms, terminando hace dos horas.
    async function withHistory(...probeIds: string[]) {
      const hour = 60 * MINUTE;
      const now = Math.floor(Date.now() / hour) * hour;
      await prisma.hourlyStat.createMany({
        data: probeIds.flatMap((probeId) =>
          services.flatMap((serviceId) =>
            Array.from({ length: 48 }, (_, i) => ({
              serviceId,
              probeId,
              hourBucket: new Date(now - (i + 2) * hour),
              totalChecks: 12,
              successChecks: 12,
              latencyChecks: 12,
              avgLatencyMs: 20 + (i % 3),
            })),
          ),
        ),
      });
    }

    // Tres rondas seguidas; los servicios indicados tardan `latencyMs`.
    function paced(slow: string[], latencyMs = 400, failing: string[] = []) {
      return [11, 6, 1].map((minutesAgo) => {
        const item = round(failing, minutesAgo);
        for (const check of item.checks) {
          if (check.success && slow.includes(check.serviceId)) {
            check.latencyMs = latencyMs;
          }
        }
        return item;
      });
    }

    beforeEach(() => {
      process.env.CHECK_INTERVAL_MS = String(5 * MINUTE);
    });

    it('avisa una vez, no cuenta como caida y se cierra al normalizarse', async () => {
      const { id, token } = await register('Casa');
      await withHistory(id);
      await send(token, ...paced([services[0]]));

      const [slowdown] = await prisma.slowdown.findMany();
      expect(slowdown).toMatchObject({
        serviceId: services[0],
        peakMs: 400,
        confirmedBy: ['Casa'],
        witnesses: 1,
      });
      expect(slowdown.typicalMs).toBeCloseTo(21);
      expect(await prisma.incident.count()).toBe(0);
      expect(sendAlert).toHaveBeenCalledTimes(1);
      expect(sendAlert).toHaveBeenLastCalledWith(
        expect.stringContaining('400 ms, cuando lo normal son 21 ms'),
      );

      const dashboard = (await http().get('/dashboard').expect(200)).body as {
        service: { id: string };
        slowdown: Slowdown | null;
      }[];
      expect(
        dashboard
          .filter((item) => item.slowdown)
          .map((item) => item.service.id),
      ).toEqual([services[0]]);

      await prisma.checkResult.deleteMany();
      await prisma.vote.deleteMany();
      await send(token, ...paced([]));
      const list = (await http().get('/slowdowns/recent').expect(200))
        .body as Slowdown[];
      expect(list).toHaveLength(1);
      expect(list[0].endedAt).not.toBeNull();
      expect(sendAlert).toHaveBeenCalledTimes(2);
    });

    it('sin historico no opina', async () => {
      const { token } = await register('Casa');
      await send(token, ...paced([services[0]]));
      expect(await prisma.slowdown.count()).toBe(0);
    });

    it('si a la sonda le va lento casi todo, la lenta es ella', async () => {
      const { id, token } = await register('Casa');
      await withHistory(id);
      await send(token, ...paced(services));
      expect(await prisma.slowdown.count()).toBe(0);
    });

    it('lento solo desde una de tres no se da por bueno', async () => {
      const probes = [
        await register('A'),
        await register('B'),
        await register('C'),
      ];
      await withHistory(...probes.map((probe) => probe.id));
      await send(probes[0].token, ...paced([]));
      await send(probes[1].token, ...paced([]));
      await send(probes[2].token, ...paced([services[0]]));
      expect(await prisma.slowdown.count()).toBe(0);
    });

    it('medidas separadas por horas no cuentan como seguidas', async () => {
      const { id, token } = await register('Casa');
      await withHistory(id);
      const [first, second, last] = paced([services[0]]);
      const hoursAgo = (hours: number) =>
        new Date(Date.now() - hours * 60 * MINUTE).toISOString();
      first.measuredAt = hoursAgo(9);
      second.measuredAt = hoursAgo(5);
      await send(token, first, second, last);
      expect(await prisma.slowdown.count()).toBe(0);
    });

    it('si acaba cayendose, pasa a ser una caida y solo avisa de eso', async () => {
      const { id, token } = await register('Casa');
      await withHistory(id);
      await send(token, ...paced([services[0]]));
      sendAlert.mockClear();
      await send(token, round([services[0]], 0));

      expect((await prisma.slowdown.findFirstOrThrow()).endedAt).not.toBeNull();
      expect(await prisma.incident.count()).toBe(1);
      expect(sendAlert).toHaveBeenCalledTimes(1);
      expect(sendAlert).toHaveBeenLastCalledWith(
        expect.stringContaining('no responde'),
      );
    });

    it('entregas simultaneas abren una sola', async () => {
      const { id, token } = await register('Casa');
      await withHistory(id);
      const rounds = paced([services[0]]);
      await Promise.all(
        Array.from({ length: 5 }, () => send(token, ...rounds)),
      );
      expect(await prisma.slowdown.count()).toBe(1);
      expect(sendAlert).toHaveBeenCalledTimes(1);
    });
  });

  it('un servicio retirado deja de salir en el panel, pero conserva su ficha', async () => {
    const [retired, ...rest] = services;
    await prisma.monitoredService.update({
      where: { id: retired },
      data: { isActive: false },
    });
    const list = (await http().get('/services').expect(200)).body as {
      id: string;
    }[];
    expect(list.map(({ id }) => id).sort()).toEqual([...rest].sort());
    await http().get(`/services/${retired}`).expect(200);
  });

  describe('informe de una caida', () => {
    const minutesAgo = (minutes: number) =>
      new Date(Date.now() - minutes * MINUTE);

    // Una caida de hace 60 a 30 min, medida cada 5 min. La sonda suelta tuvo
    // un fallo propio antes, que no debe adelantar el comienzo.
    async function pastIncident() {
      const probes = [await register('A'), await register('B')];
      const lone = await register('Suelta');
      const rows = [...probes, lone].flatMap(({ id: probeId }) =>
        Array.from({ length: 22 }, (_, i) => {
          const minutes = 107 - i * 5;
          const failed =
            probeId === lone.id
              ? minutes === 82
              : minutes <= 62 && minutes >= 32;
          return {
            serviceId: services[0],
            probeId,
            roundId: `r${i}`,
            timestamp: minutesAgo(minutes),
            success: !failed,
            errorMessage: failed ? 'ETIMEDOUT' : null,
          };
        }),
      );
      await prisma.checkResult.createMany({ data: rows });
      return prisma.incident.create({
        data: {
          serviceId: services[0],
          startedAt: minutesAgo(60),
          resolvedAt: minutesAgo(26),
          confirmedBy: ['A', 'B'],
          witnesses: 3,
        },
      });
    }

    const reportOf = async (id: string) =>
      (await http().get(`/incidents/${id}`).expect(200)).body as IncidentReport;

    const ago = (date: string | null) =>
      date && Math.round((Date.now() - Date.parse(date)) / MINUTE);

    beforeEach(() => {
      process.env.CHECK_INTERVAL_MS = String(5 * MINUTE);
    });

    it('acota el principio y el final con lo que se midio', async () => {
      const report = await reportOf((await pastIncident()).id);
      expect(ago(report.lastSuccessAt)).toBe(67);
      expect(ago(report.firstFailureAt)).toBe(62);
      expect(ago(report.lastFailureAt)).toBe(32);
      expect(ago(report.recoveredAt)).toBe(27);
      expect(report.errors).toEqual([
        { message: 'ETIMEDOUT', count: 15, probes: ['A', 'B', 'Suelta'] },
      ]);
    });

    it('coloca cada medida en su tramo', async () => {
      const report = await reportOf((await pastIncident()).id);
      expect(report.lanes.map((lane) => lane.probeName)).toEqual([
        'A',
        'B',
        'Suelta',
      ]);
      const [lane] = report.lanes;
      const failing = lane.slots.filter((slot) => slot.failed > 0);
      expect(failing.reduce((sum, slot) => sum + slot.failed, 0)).toBe(7);
      const start = Date.parse(report.from) + failing[0].index * report.slotMs;
      const first = Date.parse(report.firstFailureAt ?? '');
      expect(first).toBeGreaterThanOrEqual(start);
      expect(first).toBeLessThan(start + report.slotMs);
    });

    it('no mezcla los fallos de la caida anterior', async () => {
      const incident = await pastIncident();
      await prisma.checkResult.create({
        data: {
          serviceId: services[0],
          probeId: 'central',
          timestamp: minutesAgo(90),
          success: false,
          errorMessage: 'de la anterior',
        },
      });
      await prisma.incident.create({
        data: {
          serviceId: services[0],
          startedAt: minutesAgo(95),
          resolvedAt: minutesAgo(85),
        },
      });
      const report = await reportOf(incident.id);
      expect(report.errors.map((error) => error.message)).toEqual([
        'ETIMEDOUT',
      ]);
    });

    it('una caida de dias no devuelve miles de tramos', async () => {
      const { id } = await pastIncident();
      await prisma.incident.update({
        where: { id },
        data: { startedAt: minutesAgo(3 * 24 * 60) },
      });
      const report = await reportOf(id);
      const span = Date.parse(report.to) - Date.parse(report.from);
      expect(span / report.slotMs).toBeLessThanOrEqual(98);
    });

    it('señala lo que cayo a la vez, y da 404 si no existe', async () => {
      const { id } = await pastIncident();
      await prisma.incident.createMany({
        data: [
          { serviceId: services[1], startedAt: minutesAgo(57) },
          { serviceId: services[2], startedAt: minutesAgo(10) },
        ],
      });
      const report = await reportOf(id);
      expect(report.related.map((item) => item.serviceId)).toEqual([
        services[1],
      ]);
      await http().get('/incidents/no-existe').expect(404);
    });
  });

  describe('limpieza de comprobaciones antiguas', () => {
    const daysAgo = (days: number) =>
      new Date(Date.now() - days * 24 * 60 * MINUTE);

    const check = (serviceId: string, days: number) => ({
      id: `${services.indexOf(serviceId)}-${days}`,
      serviceId,
      timestamp: daysAgo(days),
      success: true,
    });

    const left = async () =>
      (await prisma.checkResult.findMany({ select: { id: true } }))
        .map((row) => row.id)
        .sort();

    it('borra solo lo antiguo que no rodea a una caida', async () => {
      const [a, b] = services;
      await prisma.checkResult.createMany({
        data: [
          ...[1, 89.9, 90.1, 119.5, 120, 121.5, 122.5, 200].map((days) =>
            check(a, days),
          ),
          // La caida es de otro servicio: aqui no protege nada.
          check(b, 120),
        ],
      });
      await prisma.incident.create({
        data: {
          serviceId: a,
          startedAt: daysAgo(121),
          resolvedAt: daysAgo(120),
        },
      });

      expect(await app.get(RetentionService).purge()).toBe(4);
      expect(await left()).toEqual(
        ['0-1', '0-89.9', '0-119.5', '0-120', '0-121.5'].sort(),
      );
    });

    it('no toca nada de una caida que sigue abierta', async () => {
      const [a] = services;
      await prisma.checkResult.createMany({
        data: [check(a, 95), check(a, 110)],
      });
      await prisma.incident.create({
        data: { serviceId: a, startedAt: daysAgo(100) },
      });
      expect(await app.get(RetentionService).purge()).toBe(1);
      expect(await left()).toEqual(['0-95']);
    });

    it('va por tandas y deja intacto el resumen por horas', async () => {
      const [a] = services;
      await prisma.checkResult.createMany({
        data: Array.from({ length: 25 }, (_, i) => check(a, 100 + i)),
      });
      await prisma.hourlyStat.create({
        data: {
          serviceId: a,
          hourBucket: daysAgo(100),
          totalChecks: 12,
          successChecks: 12,
        },
      });
      const before = await prisma.hourlyStat.findMany();
      expect(await app.get(RetentionService).purge(new Date(), 10)).toBe(25);
      expect(await left()).toEqual([]);
      expect(await prisma.hourlyStat.findMany()).toEqual(before);
    });
  });
});
