export const CENTRAL_PROBE_ID = 'central';

const MINUTE = 60_000;

function positive(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function checkIntervalMs(): number {
  return positive(process.env.CHECK_INTERVAL_MS, 5 * MINUTE);
}

/**
 * Cada cuanto da señales un agente sin novedades. Es una hora, y no cinco
 * minutos, por el plan gratuito: cada visita despierta a Render y a Neon, y
 * tenerlos siempre encendidos agotaria las horas de computo de Neon. Un cambio
 * de estado se envia al momento, asi que el silencio tambien informa.
 */
export function heartbeatIntervalMs(): number {
  return positive(process.env.AGENT_HEARTBEAT_MS, 60 * MINUTE);
}

/** Cuanto puede callar una sonda antes de darla por desconectada. */
export function silenceLimitMs(probeId: string): number {
  return probeId === CENTRAL_PROBE_ID
    ? 3 * checkIntervalMs()
    : 1.5 * heartbeatIntervalMs();
}
