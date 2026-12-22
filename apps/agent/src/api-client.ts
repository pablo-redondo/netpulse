import type {
  AgentConfig,
  AgentReceipt,
  AgentRound,
} from '@netpulse/shared-types';

/** Render tarda cerca de un minuto en despertar. */
const TIMEOUT_MS = 90_000;

/** El servidor ha respondido, y repetir lo mismo no va a cambiar la respuesta. */
export class RejectedError extends Error {}
/** El token no vale: revocado o mal copiado. */
export class UnauthorizedError extends Error {}

export class ApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  getConfig(): Promise<AgentConfig> {
    return this.request<AgentConfig>('GET', '/agent/config');
  }

  sendRounds(rounds: AgentRound[]): Promise<AgentReceipt> {
    return this.request<AgentReceipt>('POST', '/agent/rounds', { rounds });
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      // Una redireccion podria llevarse el token a otro sitio.
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return (await response.json()) as T;

    const detail = `${response.status} ${(await response.text()).slice(0, 200)}`;
    if (response.status === 401) throw new UnauthorizedError(detail);
    if (response.status === 400 || response.status === 413) {
      throw new RejectedError(detail);
    }
    throw new Error(detail);
  }
}
