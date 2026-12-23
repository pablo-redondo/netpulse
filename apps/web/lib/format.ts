import type { CheckResult, Consensus, Slowdown } from '@netpulse/shared-types';

export type ServiceState = 'up' | 'slow' | 'unstable' | 'down' | 'unknown';

// Umbral por debajo del cual un servicio que ahora responde se considera
// inestable: sigue en pie, pero ha fallado lo suficiente en la ventana como
// para que decir "Operativo" a secas fuese engañoso.
const UNSTABLE_UPTIME_THRESHOLD = 99;

// El Worker corre en UTC. Sin zona explícita, el servidor pintaría unas horas
// y el navegador otras.
const TIME_ZONE = 'Europe/Madrid';

export function stateOf(
  latest: CheckResult | null,
  uptimePercent: number | null = null,
  consensus?: Consensus,
  slowdown?: Slowdown | null,
): ServiceState {
  if (!latest) return 'unknown';
  // Con sondas votando manda la mayoría. Si ninguna puede votar (el backend
  // acaba de despertar), se enseña lo último que se supo.
  if (consensus?.state === 'down') return 'down';
  if (consensus?.state === 'split') return 'unstable';
  if (!latest.success) return 'down';
  if (slowdown) return 'slow';
  if (uptimePercent !== null && uptimePercent < UNSTABLE_UPTIME_THRESHOLD) {
    return 'unstable';
  }
  return 'up';
}

/** Peor estado del conjunto: un caído manda sobre un inestable. */
/** Lo que necesita atención, primero. */
export const SEVERITY: Record<ServiceState, number> = {
  down: 0,
  unstable: 1,
  slow: 2,
  unknown: 3,
  up: 4,
};

export function worstState(states: ServiceState[]): ServiceState {
  if (states.includes('down')) return 'down';
  if (states.includes('unstable')) return 'unstable';
  if (states.includes('slow')) return 'slow';
  if (states.every((state) => state === 'unknown')) return 'unknown';
  return 'up';
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2).replace('.', ',')} s`;
}

export function formatUptime(percent: number | null): string {
  if (percent === null) return '—';
  // Dos decimales solo cuando aportan: 100 % y 0 % se leen mejor enteros. Se
  // trunca en vez de redondear para que 99,996 no aparezca como 100,00.
  if (percent === 100 || percent === 0) return `${percent} %`;
  return `${(Math.floor(percent * 100) / 100).toFixed(2).replace('.', ',')} %`;
}

export function formatCount(value: number): string {
  // Agrupación manual: es-ES no separa los millares de cuatro cifras.
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatDateTime(iso: string | number, withSeconds = false): string {
  return new Date(iso).toLocaleString('es-ES', {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds && { second: '2-digit' }),
  });
}

export function formatDate(iso: string | number): string {
  return new Date(iso).toLocaleDateString('es-ES', {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Marca de eje: hora en la ventana de un día, fecha en las largas. */
export function formatTick(time: number, hours: number): string {
  return new Date(time).toLocaleString('es-ES', {
    timeZone: TIME_ZONE,
    ...(hours <= 24
      ? { hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short' }),
  });
}

export function formatRelative(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `hace ${seconds} s`;
  if (seconds < 3600) return `hace ${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `hace ${Math.floor(seconds / 3600)} h`;
  return `hace ${Math.floor(seconds / 86400)} d`;
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  return `${Math.floor(hours / 24)} días`;
}

/** "a, b y c" */
export function joinNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

// El seed guarda el rango CIDR ilustrativo dentro del nombre del grupo,
// ej. "VLAN 10 - Web (10.0.10.0/24)".
export function splitVlanGroup(vlanGroup: string): {
  label: string;
  cidr: string | null;
} {
  const match = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(vlanGroup);
  if (!match) return { label: vlanGroup, cidr: null };
  return { label: match[1], cidr: match[2] };
}

/** Quita del nombre la IP entre paréntesis, que no cabe en una etiqueta. */
export function shortName(name: string): string {
  return name.replace(/\s*\([\d.]+\)$/, '');
}
