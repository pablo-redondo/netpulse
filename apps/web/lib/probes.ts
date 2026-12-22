import type { Consensus, Probe, ProbeState } from '@netpulse/shared-types';
import { formatRelative, type ServiceState } from '@/lib/format';

/** Las sondas usan los mismos glifos que los servicios. */
export const PROBE_GLYPH: Record<ProbeState, ServiceState> = {
  online: 'up',
  blind: 'unstable',
  offline: 'down',
  pending: 'unknown',
};

export const PROBE_LABEL: Record<ProbeState, string> = {
  online: 'Conectada',
  blind: 'Sin red',
  offline: 'Desconectada',
  pending: 'Sin estrenar',
};

export function describeProbe(probe: Probe): string {
  const seen = probe.lastSeenAt ? formatRelative(probe.lastSeenAt) : null;
  switch (probe.state) {
    case 'pending':
      return 'Registrada, pero todavía no ha conectado nunca.';
    case 'offline':
      return probe.isCentral
        ? `Dormido desde ${seen}. Vuelve a medir al recibir visitas.`
        : `No da señales desde ${seen}, así que no vota.`;
    case 'blind':
      return 'En su última ronda le falló casi todo: el problema es de su conexión, así que no vota.';
    case 'online':
      return `Vota. Última señal ${seen}.`;
  }
}

/** El consenso dicho con palabras. */
export function describeConsensus({ state, up, down }: Consensus): string {
  const total = up + down;
  if (state === 'unknown') {
    return 'Ninguna sonda puede votar ahora mismo. Se enseña lo último que se supo.';
  }
  if (total === 1) {
    return state === 'up'
      ? 'Solo vota una sonda, y le responde.'
      : 'Solo vota una sonda, y no le responde. Con otra se podría descartar que sea su conexión.';
  }
  if (state === 'up') return `Responde desde las ${total} sondas.`;
  if (state === 'down') {
    return down === total
      ? `No responde desde ninguna de las ${total} sondas.`
      : `No responde desde ${down} de ${total} sondas: hay mayoría, cuenta como caída.`;
  }
  return `No responde desde ${down} de ${total} sondas. Sin mayoría no cuenta como caída.`;
}
