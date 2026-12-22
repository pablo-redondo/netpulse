import { Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { RetentionService } from './retention.service';

const DAY = 24 * 60 * 60 * 1000;

describe('RetentionService', () => {
  const executeRaw = jest.fn();
  let service: RetentionService;

  beforeEach(() => {
    executeRaw.mockReset().mockResolvedValue(0);
    service = new RetentionService({
      $executeRaw: executeRaw,
    } as unknown as PrismaService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('limpia una vez al dia, no en cada ronda', async () => {
    const now = Date.now();
    await service.purgeIfDue(now);
    await service.purgeIfDue(now + DAY / 2);
    expect(executeRaw).toHaveBeenCalledTimes(1);
    await service.purgeIfDue(now + DAY);
    expect(executeRaw).toHaveBeenCalledTimes(2);
  });

  it('un fallo al limpiar no llega a quien mide', async () => {
    const error = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    executeRaw.mockRejectedValue(new Error('sin conexion'));
    await expect(service.purgeIfDue()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('sin conexion'));
  });

  it('no se queda borrando sin fin', async () => {
    executeRaw.mockResolvedValue(10);
    await expect(service.purge(new Date(), 10)).resolves.toBe(200);
  });
});
