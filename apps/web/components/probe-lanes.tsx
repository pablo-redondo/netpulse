import type { IncidentReport, ReportSlot } from '@netpulse/shared-types';
import { formatDateTime, formatTick } from '@/lib/format';

function slotState(slot: ReportSlot | undefined): 'none' | 'ok' | 'warn' | 'bad' {
  const counted = slot ? slot.total - slot.discarded : 0;
  if (!slot || counted === 0) return 'none';
  if (slot.failed === 0) return 'ok';
  return slot.failed === counted ? 'bad' : 'warn';
}

function describe(slot: ReportSlot | undefined): string {
  if (!slot) return 'sin medir';
  if (slot.discarded === slot.total) return 'la sonda estaba sin red';
  return slot.failed === 0
    ? 'responde'
    : `falla ${slot.failed} de ${slot.total - slot.discarded}`;
}

/** Una pista por sonda, como en un analizador lógico: arriba responde, abajo no. */
export function ProbeLanes({ report }: { report: IncidentReport }) {
  const { lanes, slotMs, incident } = report;
  const from = new Date(report.from).getTime();
  const count = Math.max(1, Math.ceil((new Date(report.to).getTime() - from) / slotMs));
  const position = (time: number) => ((time - from) / (count * slotMs)) * 100;
  const start = position(new Date(incident.startedAt).getTime());
  const end = incident.resolvedAt ? position(new Date(incident.resolvedAt).getTime()) : 100;
  // La hora no basta en una caída de varios días.
  const tick = (time: number) =>
    count * slotMs > 86_400_000 ? formatDateTime(time) : formatTick(time, 24);

  return (
    <figure className="lanes">
      <div className="lanes-body">
        <span className="lanes-window" aria-hidden>
          <span style={{ left: `${start}%`, width: `${end - start}%` }} />
        </span>
        {lanes.map((lane) => {
          const byIndex = new Map(lane.slots.map((slot) => [slot.index, slot]));
          return (
            <div key={lane.probeId} className="lane">
              <span>{lane.probeName}</span>
              <span
                className="lane-slots"
                role="img"
                aria-label={
                  lane.firstFailureAt
                    ? `Falla desde ${formatDateTime(lane.firstFailureAt)}`
                    : 'No llegó a fallar'
                }
              >
                {Array.from({ length: count }, (_, i) => (
                  <span
                    key={i}
                    className={`is-${slotState(byIndex.get(i))}`}
                    title={`${formatDateTime(from + i * slotMs)}: ${describe(byIndex.get(i))}`}
                  />
                ))}
              </span>
            </div>
          );
        })}
        <div className="lanes-axis" aria-hidden>
          {[0, 0.5].map((ratio) => (
            <span key={ratio} style={{ left: `${ratio * 100}%` }}>
              {tick(from + ratio * count * slotMs)}
            </span>
          ))}
          <span className="is-end">{tick(new Date(report.to).getTime())}</span>
        </div>
      </div>
      <figcaption>
        Arriba, responde; abajo, en rojo, no. Donde no hay nada, no se midió o la sonda estaba sin
        red. La franja clara es el tiempo que el incidente estuvo abierto.
      </figcaption>
    </figure>
  );
}
