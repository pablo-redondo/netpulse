import type { LatencyBaseline } from '@netpulse/shared-types';

/** Medidas seguidas que hacen falta para opinar. */
export const RECENT_CHECKS = 3;
/** Horas de historico minimas. Con menos, todo pareceria raro. */
const MIN_HOURS = 12;

const DEVIATIONS = 4;
const MIN_RATIO = 2;
const MIN_EXTRA_MS = 50;
// Convierte la desviacion absoluta mediana en una desviacion tipica.
const MAD_TO_SIGMA = 1.4826;

/**
 * Limite a partir del cual un servicio va anormalmente lento.
 *
 * Se trabaja con logaritmos porque la latencia no es simetrica: tiene un suelo
 * (la distancia) y una cola larga hacia arriba. Y con mediana y MAD en vez de
 * media y desviacion tipica porque un solo pico de 5 s en el historico hincharia
 * las dos ultimas hasta que nada volviera a parecer lento.
 *
 * Los minimos cubren a los servicios muy estables: con una dispersion casi nula,
 * pasar de 12 a 15 ms seria "anormal" y no le importa a nadie.
 */
export function toBaseline(
  logMedian: number,
  logMad: number,
  hours: number,
): LatencyBaseline | null {
  if (hours < MIN_HOURS) return null;
  const typicalMs = Math.exp(logMedian);
  const spread = Math.exp(logMedian + DEVIATIONS * MAD_TO_SIGMA * logMad);
  return {
    typicalMs,
    limitMs: Math.max(spread, typicalMs * MIN_RATIO, typicalMs + MIN_EXTRA_MS),
    hours,
  };
}

/** `unsure`: ni lo bastante lento para afirmarlo ni de vuelta a la normalidad. */
export type Pace = 'slow' | 'normal' | 'unsure';

/** La del medio de tres: un pico suelto no la mueve. */
export function middle(latencies: number[]): number {
  return [...latencies].sort((a, b) => a - b)[latencies.length >> 1];
}

/**
 * Entrar cuesta mas que salir de dudas: para `slow` tienen que superar el limite
 * las tres medidas, asi que ni un pico ni la primera ronda tras despertar el
 * servidor cuentan. Para `normal` hay que bajar claramente del limite, y no
 * rozarlo, o un servicio en la frontera abriria y cerraria sin parar.
 */
export function judge(latencies: number[], baseline: LatencyBaseline): Pace {
  if (Math.min(...latencies) > baseline.limitMs) return 'slow';
  const release = Math.sqrt(baseline.typicalMs * baseline.limitMs);
  return middle(latencies) <= release ? 'normal' : 'unsure';
}

/** Mismas reglas que las caidas: mayoria para abrir y mayoria para cerrar. */
export function slowdownTransition(
  paces: Pace[],
  isOpen: boolean,
): 'open' | 'close' | null {
  const majority = (pace: Pace) =>
    paces.filter((item) => item === pace).length * 2 > paces.length;
  if (!isOpen) return majority('slow') ? 'open' : null;
  return majority('normal') ? 'close' : null;
}
