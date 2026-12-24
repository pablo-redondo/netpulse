import Link from 'next/link';

const PULSO = 'M0 27H20L27 15 36 40 43 27H64';

/** El puerto partido por el pulso que lo atraviesa. El corte es una máscara porque el fondo cambia de color. */
export function Wordmark() {
  return (
    <Link href="/" className="wordmark" aria-label="NetPulse, inicio">
      <svg viewBox="0 8 64 48" aria-hidden>
        <mask id="corte-pulso" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <path fill="#fff" d="M0 0h64v64H0z" />
          <path stroke="#000" strokeWidth="12" d={PULSO} />
        </mask>
        <path mask="url(#corte-pulso)" className="wordmark-port" d="M9.5 10.5H54.5V42.5H44.5V53.5H19.5V42.5H9.5Z" />
        <path className="wordmark-pulse" d={PULSO} />
      </svg>
      NetPulse
    </Link>
  );
}
