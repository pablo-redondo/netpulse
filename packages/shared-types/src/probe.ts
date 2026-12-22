import type { CheckType } from './check-type';
import type { LatencyBaseline } from './slowdown';

/**
 * - `online`: da señales y ve la red con normalidad.
 * - `blind`: en su ultima ronda le fallo casi todo, asi que el problema es de
 *   su propia conexion. No vota.
 * - `offline`: lleva demasiado sin dar señales. No vota.
 * - `pending`: registrada, pero nunca ha conectado.
 */
export type ProbeState = 'online' | 'blind' | 'offline' | 'pending';

export interface Probe {
  id: string;
  name: string;
  location: string | null;
  isCentral: boolean;
  state: ProbeState;
  lastSeenAt: string | null;
  createdAt: string;
}

/** Lo ultimo que una sonda ha visto de un servicio. */
export interface ProbeVote {
  probeId: string;
  probeName: string;
  success: boolean;
  latencyMs: number | null;
  errorMessage: string | null;
  measuredAt: string;
}

/**
 * - `down`: falla desde mas de la mitad de las sondas que votan.
 * - `split`: falla desde alguna, pero no desde la mayoria.
 * - `unknown`: ninguna sonda puede votar ahora mismo.
 */
export type ConsensusState = 'up' | 'down' | 'split' | 'unknown';

export interface Consensus {
  state: ConsensusState;
  up: number;
  down: number;
  /** Solo los votos que cuentan. */
  votes: ProbeVote[];
}

export interface ServiceProbeSummary {
  probe: Probe;
  vote: ProbeVote | null;
  totalChecks: number;
  successChecks: number;
  uptimePercent: number | null;
  avgLatencyMs: number | null;
  /** La grafica de latencia del servicio usa las medidas de esta sonda. */
  isLatencyReference: boolean;
  /** null mientras no haya historico suficiente. */
  baseline: LatencyBaseline | null;
}

export interface ServiceProbes {
  consensus: Consensus;
  probes: ServiceProbeSummary[];
}

// --- Protocolo entre el agente y el servidor -------------------------------

/** Lo que el servidor le dice al agente que haga. */
export interface AgentConfig {
  probe: { id: string; name: string };
  checkIntervalMs: number;
  /** Cada cuanto da señales si no hay novedades. */
  heartbeatIntervalMs: number;
  services: {
    id: string;
    name: string;
    type: CheckType;
    target: string;
    expectedContent: string | null;
  }[];
}

export interface AgentCheck {
  serviceId: string;
  success: boolean;
  latencyMs: number | null;
  statusCode: number | null;
  errorMessage: string | null;
  certExpiresAt: string | null;
  details: string | null;
}

/** Una pasada completa por el catalogo. `id` la hace idempotente. */
export interface AgentRound {
  id: string;
  measuredAt: string;
  checks: AgentCheck[];
}

export interface AgentReceipt {
  accepted: number;
  /** Ya estaban guardadas: el agente reintento un envio que si habia llegado. */
  duplicates: number;
  /** Fuera de la ventana de tiempo, o de un servicio que ya no existe. */
  ignored: number;
}
