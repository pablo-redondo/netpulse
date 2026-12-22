import Link from 'next/link';
import { StateGlyph, stateLabel } from '@/components/state-mark';
import type { ServiceOverview } from '@/lib/api';
import { formatLatency, splitVlanGroup, stateOf, type ServiceState } from '@/lib/format';

const WIDTH = 1300;
const HUB_X = 60;
const FIRST = 350;
const LAST = 1140;
const TOP = 175;
const ROW = 215;

interface Station {
  id: string;
  name: string;
  type: string;
  state: ServiceState;
  latency: number | null;
}

/** Quita del nombre lo que la estación ya dice con su etiqueta de protocolo. */
function shortName(name: string): string {
  return name.replace(/\s*\([\d.]+\)$/, '');
}

/**
 * La red como plano de metro: cada VLAN es una línea, cada servicio una
 * estación y el router el intercambiador. En pantallas estrechas el mismo
 * plano se recorre en vertical.
 */
export function MetroMap({ overviews }: { overviews: ServiceOverview[] }) {
  const groups = new Map<string, Station[]>();
  for (const { service, latest, consensus, uptime } of overviews) {
    const key = service.vlanGroup ?? 'Sin grupo';
    const station = {
      id: service.id,
      name: service.name,
      type: service.type,
      state: stateOf(latest, uptime.uptimePercent, consensus),
      latency: latest?.latencyMs ?? null,
    };
    groups.set(key, [...(groups.get(key) ?? []), station]);
  }
  const lines = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'es'))
    .map(([group, stations]) => ({ ...splitVlanGroup(group), stations }));

  const longest = Math.max(...lines.map((line) => line.stations.length), 2);
  const pitch = (LAST - FIRST) / (longest - 1);
  const height = TOP + (lines.length - 1) * ROW + 70;
  const hubY = TOP + ((lines.length - 1) * ROW) / 2;

  return (
    <>
      <svg
        className="metro"
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="group"
        aria-label="Plano de la red: una línea por VLAN, todas unidas en el router"
      >
        {lines.map((line, row) => {
          const y = TOP + row * ROW;
          const bend = Math.abs(y - hubY);
          const end = FIRST + (line.stations.length - 1) * pitch;
          const track = `M${HUB_X},${hubY}h30L${HUB_X + 30 + bend * 0.8},${y}H${end}`;
          return (
            <g key={line.label}>
              <path d={track} className="metro-track" />
              <circle r="5" className="metro-packet" style={{ offsetPath: `path("${track}")`, animationDelay: `${row * -2.3}s` }} />
              <text x={FIRST - 22} y={y + 40} className="metro-line-name">
                {line.label}
                {line.cidr && <tspan dx="12">{line.cidr}</tspan>}
              </text>
              {line.stations.map((station, i) => {
                const x = FIRST + i * pitch;
                return (
                  <Link key={station.id} href={`/services/${station.id}`} className={`metro-station is-${station.state}`}>
                    <title>{`${station.name}: ${stateLabel(station.state)}, ${formatLatency(station.latency)}`}</title>
                    <rect x={x - 24} y={y - 24} width="48" height="48" className="metro-hit" />
                    <circle cx={x} cy={y} r="13" />
                    {station.state === 'down' && (
                      <path d={`M${x - 5},${y - 5}l10,10m0,-10l-10,10`} className="metro-cross" />
                    )}
                    {station.state === 'unstable' && (
                      <path d={`M${x},${y - 6}v7m0,4v1`} className="metro-cross" />
                    )}
                    <text transform={`translate(${x + 6},${y - 24}) rotate(-38)`}>
                      {shortName(station.name)}
                    </text>
                  </Link>
                );
              })}
            </g>
          );
        })}
        <circle cx={HUB_X} cy={hubY} r="24" className="metro-hub" />
        <text x={HUB_X} y={hubY + 52} textAnchor="middle" className="metro-line-name">
          Router
        </text>
      </svg>

      <div className="metro-list">
        {lines.map((line) => (
          <section key={line.label}>
            <h2>
              {line.label} {line.cidr && <span>{line.cidr}</span>}
            </h2>
            <ul>
              {line.stations.map((station) => (
                <li key={station.id} className={`is-${station.state}`}>
                  <Link href={`/services/${station.id}`}>
                    {station.name}
                    <span>
                      {station.state !== 'up' && <StateGlyph state={station.state} />}
                      {station.state === 'up' ? formatLatency(station.latency) : stateLabel(station.state)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
