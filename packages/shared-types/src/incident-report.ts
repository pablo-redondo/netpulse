import type { Incident } from './check-result';
import type { CheckType } from './check-type';

/** Un tramo de la linea de tiempo de una sonda. */
export interface ReportSlot {
  /** Posicion: empieza en `from + index * slotMs`. Los tramos sin medidas no vienen. */
  index: number;
  total: number;
  failed: number;
  /** Medidas que no cuentan porque la sonda estaba sin red. */
  discarded: number;
}

export interface ReportLane {
  probeId: string;
  probeName: string;
  slots: ReportSlot[];
  firstFailureAt: string | null;
  /** Primera respuesta correcta despues de su ultimo fallo. */
  recoveredAt: string | null;
}

/**
 * Todo lo que se sabe de una caida. Las horas de `Incident` son cuando el
 * servidor la confirmo y la dio por cerrada; las de aqui, lo que se midio.
 */
export interface IncidentReport {
  incident: Incident;
  service: { id: string; name: string; type: CheckType; target: string };
  from: string;
  to: string;
  slotMs: number;
  lanes: ReportLane[];
  /** La caida empezo en algun momento entre estas dos medidas. */
  lastSuccessAt: string | null;
  firstFailureAt: string | null;
  /** Y termino en algun momento entre estas otras dos. */
  lastFailureAt: string | null;
  recoveredAt: string | null;
  errors: { message: string; count: number; probes: string[] }[];
  /** Caidas de otros servicios que coincidieron con el principio de esta. */
  related: Incident[];
}
