import type { ServiceState } from '@/lib/format';

/**
 * Un puerto RJ45. La silueta ya dice el estado: con cable, responde; vacío, no.
 * El LED izquierdo es el estado y el derecho parpadea al ritmo de la latencia,
 * como el de actividad de un switch de verdad.
 */
export function Port({
  state,
  type,
  latency = null,
}: {
  state: ServiceState;
  type: string;
  latency?: number | null;
}) {
  const plugged = state !== 'down' && state !== 'unknown';
  // Entre 0,5 s (unos pocos ms) y 3 s (un segundo o más).
  const period = 0.5 + 2.5 * Math.min(1, Math.log10(Math.max(1, latency ?? 1)) / 3);
  return (
    <svg viewBox="0 0 48 46" className={`port is-${state}`} data-type={type} aria-hidden>
      <rect x="3" y="1" width="13" height="7" rx="1.5" className="port-led" />
      <rect
        x="32"
        y="1"
        width="13"
        height="7"
        rx="1.5"
        className="port-led is-activity"
        style={{ animationDuration: `${period.toFixed(2)}s` }}
      />
      <path d="M3 11h42v26H34v7H14v-7H3Z" className="port-jack" />
      <path d="M10 13v6m4-6v6m4-6v6m4-6v6m4-6v6m4-6v6m4-6v6m4-6v6" className="port-pins" />
      {plugged && (
        <>
          <path d="M7 16h34v18H7Z" className="port-plug" />
          <path d="M15 22h18v22H15Z" className="port-cable" />
          <path d="M18 28h12m-12 4h12m-12 4h12" className="port-grip" />
        </>
      )}
    </svg>
  );
}

/** El equipo recién encendido, probando los LED uno a uno. */
export function IdleSwitch({ off = false }: { off?: boolean }) {
  return (
    <div className="plate idle" data-off={off || undefined} aria-hidden>
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} style={{ '--n': i } as React.CSSProperties}>
          <Port state="unknown" type="" />
        </span>
      ))}
    </div>
  );
}
