import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { CheckType } from '@netpulse/shared-types';
import type { CheckOutcome, CheckStrategy, CheckTarget } from './types';

const TIMEOUT_MS = 10_000;
const USER_AGENT = 'NetPulse-Monitor/1.0 (portfolio project)';

// Node prueba cada direccion de un host durante 250 ms y pasa a la siguiente.
// Si todas tardan un poco mas, da la conexion por perdida aunque el servicio
// este bien. Es un ajuste global del proceso, asi que vale tambien para TCP y TLS.
setDefaultAutoSelectFamilyAttemptTimeout(2_000);

// fetch resume cualquier problema de red como "fetch failed" y deja el motivo
// (DNS, conexion rechazada, certificado) en `cause`.
function describe(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown HTTP error';
  const { cause } = error;
  // Si fallan todas las direcciones del host, cada motivo va en `errors` y el
  // mensaje del conjunto llega vacio.
  if (cause instanceof AggregateError) {
    const reasons = cause.errors
      .filter((reason): reason is Error => reason instanceof Error)
      .map((reason) => reason.message);
    if (reasons.length > 0) return [...new Set(reasons)].join('; ');
  }
  return cause instanceof Error && cause.message
    ? cause.message
    : error.message;
}

// Quien responde "vas demasiado rapido" esta en pie. GitHub lo dice con un 403 y
// el contador a cero, y desde Render pasa a menudo porque la IP se comparte.
function isRateLimited(response: Response): boolean {
  return (
    response.status === 429 ||
    (response.status === 403 &&
      response.headers.get('x-ratelimit-remaining') === '0')
  );
}

export class HttpCheckStrategy implements CheckStrategy {
  readonly type = CheckType.HTTP;

  async run(
    target: string,
    service?: Pick<CheckTarget, 'expectedContent'>,
  ): Promise<CheckOutcome> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const startedAt = Date.now();

    try {
      const response = await fetch(target, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': USER_AGENT },
      });
      const latencyMs = Date.now() - startedAt;
      const server = response.headers.get('server');
      const details = server ? `Server: ${server}` : null;

      if (isRateLimited(response)) {
        return {
          success: true,
          latencyMs,
          statusCode: response.status,
          errorMessage: null,
          details: [details, 'Límite de peticiones alcanzado']
            .filter(Boolean)
            .join(', '),
        };
      }

      if (response.status >= 400) {
        return {
          success: false,
          latencyMs,
          statusCode: response.status,
          errorMessage: null,
          details,
        };
      }

      const expectedContent = service?.expectedContent;
      if (expectedContent) {
        const body = await response.text();
        if (!body.includes(expectedContent)) {
          return {
            success: false,
            latencyMs,
            statusCode: response.status,
            errorMessage: `El contenido esperado ("${expectedContent}") no aparece en la respuesta`,
            details,
          };
        }
      }

      return {
        success: true,
        latencyMs,
        statusCode: response.status,
        errorMessage: null,
        details,
      };
    } catch (error) {
      return {
        success: false,
        latencyMs: null,
        statusCode: null,
        errorMessage: describe(error),
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
