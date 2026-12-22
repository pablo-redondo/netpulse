/** Ritmo normal de un servicio visto desde una sonda, segun su historico. */
export interface LatencyBaseline {
  typicalMs: number;
  /** A partir de aqui se considera anormalmente lento. */
  limitMs: number;
  /** Horas de historico con las que se ha calculado. */
  hours: number;
}

/** Tramo en el que un servicio respondia, pero mucho mas lento que de costumbre. */
export interface Slowdown {
  id: string;
  serviceId: string;
  serviceName: string;
  startedAt: string;
  endedAt: string | null;
  /** Lo normal en ese momento, desde la sonda que peor lo veia. */
  typicalMs: number;
  /** Lo peor que llego a tardar, desde esa misma sonda. */
  peakMs: number;
  confirmedBy: string[];
  /** Cuantas sondas podian opinar. */
  witnesses: number;
}
