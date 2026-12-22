import { Logger } from '@nestjs/common';
import type { SchedulerRegistry } from '@nestjs/schedule';
import type { CheckRunner } from '@netpulse/checks';
import type { ProbesService } from '../probes/probes.service';
import type { Round, RoundsService } from '../probes/rounds.service';
import type { RetentionService } from '../retention/retention.service';
import type { ServicesService } from '../services/services.service';
import { ScheduleService } from './schedule.service';

const OK = {
  success: true,
  latencyMs: 10,
  statusCode: 200,
  errorMessage: null,
};

describe('ScheduleService', () => {
  let intervals: NodeJS.Timeout[];
  let findAllActive: jest.Mock;
  let record: jest.Mock;
  let errorSpy: jest.SpyInstance;
  let service: ScheduleService;

  // Deja correr la ronda inicial, que se lanza con `void`.
  const start = async () => {
    service.onModuleInit();
    await new Promise((resolve) => setImmediate(resolve));
  };

  beforeEach(() => {
    intervals = [];
    findAllActive = jest.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    record = jest.fn().mockResolvedValue(undefined);
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    service = new ScheduleService(
      {
        addInterval: (_name: string, interval: NodeJS.Timeout) => {
          intervals.push(interval);
        },
      } as unknown as SchedulerRegistry,
      { findAllActive } as unknown as ServicesService,
      {
        execute: jest.fn().mockResolvedValue(OK),
      } as unknown as CheckRunner,
      { record } as unknown as RoundsService,
      {
        reportSilentProbes: jest.fn().mockResolvedValue(undefined),
      } as unknown as ProbesService,
      {
        purgeIfDue: jest.fn().mockResolvedValue(undefined),
      } as unknown as RetentionService,
    );
  });

  afterEach(() => {
    intervals.forEach((interval) => clearInterval(interval));
    jest.restoreAllMocks();
  });

  // Regresion: la base de datos inaccesible hacia rechazar runChecks, y como
  // se invoca con `void`, Node mataba el proceso por unhandled rejection. En
  // Render eso era un bucle de reinicio que tumbaba tambien los endpoints de
  // lectura y el health check.
  it.each([
    ['al leer los servicios', () => findAllActive],
    ['al guardar la ronda', () => record],
  ])('sobrevive a una base de datos inaccesible %s', async (_when, mock) => {
    mock().mockRejectedValue(new Error('Can not reach database server'));

    await start();

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Can not reach database server'),
    );
    expect(intervals).toHaveLength(1);
  });

  it('entrega la ronda del servidor como una sonda mas', async () => {
    await start();

    const [probeId, rounds] = record.mock.calls[0] as [string, Round[]];
    expect(probeId).toBe('central');
    expect(rounds).toHaveLength(1);
    expect(rounds[0].checks).toEqual([
      { serviceId: 'a', ...OK },
      { serviceId: 'b', ...OK },
    ]);
  });
});
