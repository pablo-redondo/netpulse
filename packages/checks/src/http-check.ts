import { CheckType } from '@netpulse/shared-types';
import type { CheckOutcome, CheckStrategy, CheckTarget } from './types';

const TIMEOUT_MS = 10_000;
const USER_AGENT = 'NetPulse-Monitor/1.0 (portfolio project)';

// fetch resume cualquier problema de red como "fetch failed" y deja el motivo
// (DNS, conexion rechazada, certificado) en `cause`.
function describe(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown HTTP error';
  const { cause } = error;
  return cause instanceof Error && cause.message
    ? cause.message
    : error.message;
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
