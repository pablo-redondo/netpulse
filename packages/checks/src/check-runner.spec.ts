import { CheckType } from '@netpulse/shared-types';
import { CheckRunner } from './check-runner';
import type { CheckOutcome } from './types';

const OK: CheckOutcome = {
  success: true,
  latencyMs: 42,
  statusCode: 200,
  errorMessage: null,
};

describe('CheckRunner', () => {
  it.each(Object.values(CheckType))(
    'elige la estrategia %s y le pasa el target y el servicio',
    async (type) => {
      const runs = new Map(
        Object.values(CheckType).map((t) => [
          t,
          jest.fn().mockResolvedValue(OK),
        ]),
      );
      const runner = new CheckRunner(
        [...runs].map(([t, run]) => ({ type: t, run })),
      );
      const service = { type, target: 'destino', expectedContent: null };

      await expect(runner.execute(service)).resolves.toBe(OK);

      expect(runs.get(type)).toHaveBeenCalledWith('destino', service);
      for (const [t, run] of runs) {
        if (t !== type) expect(run).not.toHaveBeenCalled();
      }
    },
  );

  it.each([
    [new Error('boom'), 'boom'],
    ['no soy un Error', 'Unknown check error'],
  ])(
    'convierte un rechazo en una comprobacion fallida',
    async (reason, message) => {
      const run = jest.fn().mockRejectedValue(reason);
      const runner = new CheckRunner([{ type: CheckType.HTTP, run }]);

      await expect(
        runner.execute({ type: 'HTTP', target: 'x', expectedContent: null }),
      ).resolves.toEqual({
        success: false,
        latencyMs: null,
        statusCode: null,
        errorMessage: message,
      });
    },
  );

  it('falla sin lanzar si no hay estrategia para el tipo', async () => {
    const outcome = await new CheckRunner([]).execute({
      type: 'NTP',
      target: 'x',
      expectedContent: null,
    });
    expect(outcome.success).toBe(false);
    expect(outcome.errorMessage).toContain('NTP');
  });
});
