import type { CheckType, MonitoredService } from '@netpulse/shared-types';

/** Lo minimo que hace falta saber de un servicio para comprobarlo. */
export type CheckTarget = Pick<
  MonitoredService,
  'type' | 'target' | 'expectedContent'
>;

export interface CheckOutcome {
  success: boolean;
  latencyMs: number | null;
  statusCode: number | null;
  errorMessage: string | null;
  /** Solo la produce TlsCheckStrategy. */
  certExpiresAt?: Date | null;
  /** Detalle tecnico especifico del protocolo (informativo). */
  details?: string | null;
}

export interface CheckStrategy {
  readonly type: CheckType;
  // El segundo argumento solo lo usa HttpCheckStrategy (expectedContent); el
  // resto de estrategias lo ignoran.
  run(
    target: string,
    service?: Pick<CheckTarget, 'expectedContent'>,
  ): Promise<CheckOutcome>;
}
