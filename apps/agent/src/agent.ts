import { randomUUID } from 'node:crypto';
import type { CheckRunner } from '@netpulse/checks';
import type { AgentConfig, AgentRound } from '@netpulse/shared-types';
import { type ApiClient, RejectedError, UnauthorizedError } from './api-client';
import type { Store } from './store';

const ROUNDS_PER_REQUEST = 6;
const FIRST_RETRY_MS = 30_000;
const MAX_RETRY_MS = 15 * 60_000;

/** Que servicios fallan, como texto comparable. */
function failuresOf(round: AgentRound): string {
  return round.checks
    .filter((check) => !check.success)
    .map((check) => check.serviceId)
    .sort()
    .join();
}

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // fetch solo dice "fetch failed"; el motivo va en cause.
  return error.cause instanceof Error
    ? `${error.message}: ${error.cause.message}`
    : error.message;
}

/**
 * Mide siempre y habla poco. Cada ronda se guarda en disco, y solo se contacta
 * con el servidor si ha cambiado algo o si toca dar señales de vida. Medir no
 * depende nunca de que el servidor responda.
 */
export class Agent {
  /** Fallos de la ultima ronda entregada. null: aun no se ha entregado nada. */
  private lastReported: string | null = null;
  private lastContact = 0;
  private retryAt = 0;
  private retryDelay = FIRST_RETRY_MS;
  private measuring = false;
  private delivering = false;
  private lastMeasured = 0;
  private latestFailures: string | null = null;
  /** El token no vale. Insistir solo llenaria los registros del servidor. */
  stopped = false;

  constructor(
    private readonly api: Pick<ApiClient, 'getConfig' | 'sendRounds'>,
    private readonly store: Store,
    private readonly checks: Pick<CheckRunner, 'execute'>,
    private readonly log: (message: string) => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** Se llama cada pocos segundos; decide si toca medir, entregar o nada. */
  async tick(): Promise<void> {
    if (this.stopped) return;
    if (!this.store.config) {
      // Primer arranque: sin catalogo no hay nada que medir.
      if (this.now() < this.retryAt || this.delivering) return;
      this.delivering = true;
      await this.contact();
      this.delivering = false;
      if (!this.store.config) return;
    }
    // En paralelo: una entrega puede tardar minuto y medio si el servidor esta
    // dormido, y no debe retrasar la siguiente ronda.
    await Promise.all([this.measure(this.store.config), this.deliver()]);
  }

  private async measure(config: AgentConfig): Promise<void> {
    // Alineado al reloj, no al arranque: asi todas las sondas miran a la vez y
    // sus votos hablan del mismo momento.
    const slot = Math.floor(this.now() / config.checkIntervalMs);
    if (this.measuring || slot === this.lastMeasured) return;
    this.measuring = true;
    this.lastMeasured = slot;
    try {
      const measuredAt = new Date(this.now()).toISOString();
      const checks = await Promise.all(
        config.services.map(async (service) => {
          const outcome = await this.checks.execute(service);
          return {
            serviceId: service.id,
            success: outcome.success,
            latencyMs: outcome.latencyMs,
            statusCode: outcome.statusCode,
            errorMessage: outcome.errorMessage,
            certExpiresAt: outcome.certExpiresAt?.toISOString() ?? null,
            details: outcome.details ?? null,
          };
        }),
      );
      const round = { id: randomUUID(), measuredAt, checks };
      await this.store.add(round);
      this.latestFailures = failuresOf(round);
      const failed = checks.filter((check) => !check.success).length;
      this.log(
        `${checks.length - failed} de ${checks.length} responden, ${this.store.pendingCount} rondas por entregar`,
      );
    } finally {
      this.measuring = false;
    }
    await this.deliver();
  }

  private isDue(config: AgentConfig): boolean {
    if (this.latestFailures !== this.lastReported) return true;
    // Tambien alineado: si todas las sondas saludan a la vez, el servidor se
    // despierta una vez por periodo y no una por sonda.
    const period = (time: number) =>
      Math.floor(time / config.heartbeatIntervalMs);
    return period(this.now()) !== period(this.lastContact);
  }

  private async deliver(): Promise<void> {
    const { config } = this.store;
    if (!config || this.delivering || this.store.pendingCount === 0) return;
    if (this.latestFailures === null || this.now() < this.retryAt) return;
    if (!this.isDue(config)) return;

    this.delivering = true;
    try {
      while (this.store.pendingCount > 0) {
        const batch = this.store.oldest(ROUNDS_PER_REQUEST);
        if (!(await this.send(batch))) return;
      }
      await this.contact();
    } finally {
      this.delivering = false;
    }
  }

  /** true si el lote ya no esta pendiente. */
  private async send(batch: AgentRound[]): Promise<boolean> {
    try {
      const receipt = await this.api.sendRounds(batch);
      this.log(
        `Entregadas ${batch.length} rondas (${receipt.accepted} resultados nuevos, ${receipt.duplicates} repetidos)`,
      );
      this.lastReported = failuresOf(batch[batch.length - 1]);
      this.succeeded();
    } catch (error) {
      if (!(error instanceof RejectedError)) {
        this.failed(error);
        return false;
      }
      // Reintentar un lote que el servidor no entiende bloquearia la cola.
      this.log(`El servidor rechaza un lote y se descarta: ${error.message}`);
    }
    await this.store.remove(batch);
    return true;
  }

  /** Pide el catalogo, por si ha cambiado. */
  private async contact(): Promise<void> {
    try {
      await this.store.setConfig(await this.api.getConfig());
      this.succeeded();
    } catch (error) {
      this.failed(error);
    }
  }

  private succeeded(): void {
    this.lastContact = this.now();
    this.retryAt = 0;
    this.retryDelay = FIRST_RETRY_MS;
  }

  private failed(error: unknown): void {
    if (error instanceof UnauthorizedError) {
      this.stopped = true;
      this.log('El servidor no acepta el token: revisa NETPULSE_TOKEN');
      return;
    }
    // Con algo de azar, para que varias sondas no reintenten a la vez.
    const delay = this.retryDelay * (0.75 + Math.random() / 2);
    this.retryAt = this.now() + delay;
    this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_MS);
    this.log(
      `Sin contacto con el servidor (${messageOf(error)}). Reintento en ${Math.round(delay / 1000)} s`,
    );
  }
}
