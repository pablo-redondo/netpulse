import type { Consensus, ProbeState, ProbeVote } from '@netpulse/shared-types';

/** Por debajo de esto no hay muestra para distinguir una causa de la otra. */
const MIN_CHECKS_TO_JUDGE = 5;
const BLIND_FAILURE_RATIO = 0.6;

/**
 * ¿Ha fallado la red de la sonda, en vez de los servicios? El catalogo son
 * empresas distintas con infraestructura distinta; que se caigan casi todas en
 * el mismo minuto es mucho menos probable que un router apagado.
 *
 * El 60 % deja fuera la peor caida correlada creible: Cloudflare arrastraria
 * en torno a un tercio del catalogo.
 */
export function isBlindRound(checks: { success: boolean }[]): boolean {
  if (checks.length < MIN_CHECKS_TO_JUDGE) return false;
  const failed = checks.filter((check) => !check.success).length;
  return failed / checks.length >= BLIND_FAILURE_RATIO;
}

export function probeState(
  probe: { lastSeenAt: Date | null; blind: boolean },
  silenceLimit: number,
  now: number,
): ProbeState {
  if (!probe.lastSeenAt) return 'pending';
  if (now - probe.lastSeenAt.getTime() > silenceLimit) return 'offline';
  return probe.blind ? 'blind' : 'online';
}

/**
 * Mayoria estricta. Con una sola sonda manda ella; con dos tienen que
 * coincidir; con tres bastan dos. Un empate es `split`: hay un problema, pero
 * no se puede afirmar que el servicio este caido.
 */
export function decide(votes: ProbeVote[]): Consensus {
  const down = votes.filter((vote) => !vote.success).length;
  const up = votes.length - down;
  const state =
    votes.length === 0
      ? 'unknown'
      : down * 2 > votes.length
        ? 'down'
        : down > 0
          ? 'split'
          : 'up';
  return { state, up, down, votes };
}

/**
 * Que hacer con el incidente de un servicio. Abrir y cerrar piden mayoria cada
 * uno, asi que un empate no toca nada: evita abrir y cerrar sin parar cuando
 * las sondas estan divididas.
 */
export function incidentTransition(
  consensus: Consensus,
  isOpen: boolean,
): 'open' | 'resolve' | null {
  if (!isOpen) return consensus.state === 'down' ? 'open' : null;
  return consensus.up * 2 > consensus.votes.length ? 'resolve' : null;
}
