import type { CheckType } from '@netpulse/shared-types';
import { DnsCheckStrategy } from './dns-check';
import { HttpCheckStrategy } from './http-check';
import { NtpCheckStrategy } from './ntp-check';
import { TcpCheckStrategy } from './tcp-check';
import { TlsCheckStrategy } from './tls-check';
import type { CheckOutcome, CheckStrategy, CheckTarget } from './types';

function failure(errorMessage: string): CheckOutcome {
  return { success: false, latencyMs: null, statusCode: null, errorMessage };
}

/**
 * Elige la estrategia segun el tipo del servicio. Nunca rechaza: una
 * estrategia que lanza es una comprobacion fallida, no un error del monitor.
 */
export class CheckRunner {
  private readonly strategies: Map<CheckType, CheckStrategy>;

  constructor(strategies: CheckStrategy[]) {
    this.strategies = new Map(
      strategies.map((strategy) => [strategy.type, strategy]),
    );
  }

  async execute(service: CheckTarget): Promise<CheckOutcome> {
    const strategy = this.strategies.get(service.type);
    if (!strategy) {
      return failure(`No check strategy registered for type "${service.type}"`);
    }

    try {
      return await strategy.run(service.target, service);
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : 'Unknown check error',
      );
    }
  }
}

export function createCheckRunner(): CheckRunner {
  return new CheckRunner([
    new HttpCheckStrategy(),
    new DnsCheckStrategy(),
    new TcpCheckStrategy(),
    new TlsCheckStrategy(),
    new NtpCheckStrategy(),
  ]);
}
