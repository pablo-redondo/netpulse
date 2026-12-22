import Link from 'next/link';
import type { ServiceOverview } from '@/lib/api';
import { formatLatency, stateOf } from '@/lib/format';
import { median } from '@/lib/series';

const TICKS = [1, 3, 10, 30, 100, 300, 1000, 3000, 10_000];

const PROTOCOLS = [
  ['NTP', 'un paquete UDP de ida y otro de vuelta'],
  ['TCP', 'abrir la conexión y cerrarla'],
  ['DNS', 'preguntar por un nombre'],
  ['TLS', 'negociar el cifrado y leer el certificado'],
  ['HTTP', 'pedir la página entera'],
] as const;

/**
 * Última latencia de cada servicio, agrupada por protocolo. Escala
 * logarítmica: entre un NTP y un HTTP hay más de un orden de magnitud.
 */
export function LatencyScale({ overviews }: { overviews: ServiceOverview[] }) {
  const measured = overviews.flatMap((overview) =>
    overview.latest?.latencyMs != null
      ? [{ ...overview, latency: Math.max(1, overview.latest.latencyMs) }]
      : [],
  );
  if (measured.length === 0) return null;

  const low = Math.min(...measured.map((m) => m.latency));
  const high = Math.max(...measured.map((m) => m.latency));
  const from = [...TICKS].reverse().find((tick) => tick <= low) ?? TICKS[0];
  const to = TICKS.find((tick) => tick >= high && tick > from) ?? TICKS[TICKS.length - 1];
  const position = (ms: number) => (Math.log(ms / from) / Math.log(to / from)) * 100;
  const ticks = TICKS.filter((tick) => tick >= from && tick <= to);

  return (
    <div className="scale">
      <div className="scale-ticks" aria-hidden>
        {ticks.map((tick) => (
          <span key={tick} style={{ left: `${position(tick)}%` }}>
            {tick < 1000 ? `${tick} ms` : `${tick / 1000} s`}
          </span>
        ))}
      </div>
      {PROTOCOLS.map(([type, what]) => {
        const items = measured.filter((m) => m.service.type === type);
        if (items.length === 0) return null;
        const typical = median(items.map((m) => m.latency));
        return (
          <div key={type} className="scale-row">
            <h3>
              {type} <span>{what}</span>
            </h3>
            <ul className="scale-track">
              {ticks.map((tick) => (
                <li key={tick} aria-hidden className="scale-grid" style={{ left: `${position(tick)}%` }} />
              ))}
              {items.map(({ service, latest, consensus, uptime, slowdown, latency }) => {
                const left = position(latency);
                return (
                  <li key={service.id} style={{ left: `${left}%` }}>
                    <Link
                      href={`/services/${service.id}`}
                      className={`is-${stateOf(latest, uptime.uptimePercent, consensus, slowdown)}`}
                      data-side={left > 50 ? 'left' : 'right'}
                    >
                      <span>
                        {service.name}, {formatLatency(latency)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p>{formatLatency(typical)}</p>
          </div>
        );
      })}
    </div>
  );
}
