import type { ServiceState } from '@/lib/format';

const LABEL: Record<ServiceState, string> = {
  up: 'Operativo',
  slow: 'Lento',
  unstable: 'Inestable',
  down: 'Caído',
  unknown: 'Sin datos',
};

export function stateLabel(state: ServiceState): string {
  return LABEL[state];
}

/**
 * Glifo de estado. Cada uno tiene silueta propia (disco, reloj de arena,
 * triángulo, aspa, raya), así que se distinguen sin depender del color.
 */
export function StateGlyph({ state }: { state: ServiceState }) {
  return (
    <svg viewBox="0 0 12 12" className={`glyph is-${state}`} aria-hidden>
      {state === 'up' && <circle cx="6" cy="6" r="3.4" />}
      {state === 'slow' && <path d="M1.4.8h9.2L7.4 6l3.2 5.2H1.4L4.6 6Z" />}
      {state === 'unstable' && <path d="M6 1 11.4 10.6H.6Z" />}
      {state === 'down' && (
        <path d="M2.6.8 6 4.2 9.4.8 11.2 2.6 7.8 6l3.4 3.4-1.8 1.8L6 7.8l-3.4 3.4L.8 9.4 4.2 6 .8 2.6Z" />
      )}
      {state === 'unknown' && <path d="M1 5h10v2H1Z" />}
    </svg>
  );
}

export function StateMark({ state, label = LABEL[state] }: { state: ServiceState; label?: string }) {
  return (
    <span className="state-mark">
      <StateGlyph state={state} />
      {label}
    </span>
  );
}
