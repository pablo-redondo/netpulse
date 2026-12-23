import Link from 'next/link';
import { LedToggle } from '@/components/led-toggle';
import { Port } from '@/components/port';
import { stateLabel } from '@/components/state-mark';
import type { ServiceOverview } from '@/lib/api';
import { formatLatency, shortName, splitVlanGroup, stateOf } from '@/lib/format';
import { median } from '@/lib/series';

/**
 * La red como un rack: el router arriba y un switch por VLAN, cada uno con su
 * latiguillo. Los switches miden todos lo mismo, así que el cableado se puede
 * dibujar en proporciones sin medir nada en el navegador.
 */
export function Rack({ overviews }: { overviews: ServiceOverview[] }) {
  const groups = Map.groupBy(overviews, ({ service }) => service.vlanGroup ?? 'Sin grupo');
  const units = [...groups]
    .sort(([a], [b]) => a.localeCompare(b, 'es'))
    .map(([group, services]) => ({
      ...splitVlanGroup(group),
      services: services.map((overview) => ({
        ...overview,
        state: stateOf(
          overview.latest,
          overview.uptime.uptimePercent,
          overview.consensus,
          overview.slowdown,
        ),
      })),
    }));
  const count = units.length;

  return (
    <>
      <div className="rack">
        <div className="plate rack-router">
          <ul aria-hidden>
            {units
              .map((unit, i) => (
                <li key={unit.label} data-cable={i % 3}>
                  <Port state="up" type="" />
                </li>
              ))
              .reverse()}
          </ul>
          <strong>Router</strong>
          <span>Un enlace por VLAN</span>
        </div>
        <div className="rack-units">
          <svg
            className="rack-cables"
            viewBox={`0 0 100 ${count * 100}`}
            preserveAspectRatio="none"
            aria-hidden
          >
            {units.map((unit, i) => {
              // Centros de los puertos del router: 1,95, 4 y 6,05 rem de 7,5.
              const x = 80.7 - i * 27.4;
              const y = i * 100 + 50;
              const path = `M${x},0C${x},${y * 0.5} ${x - 5},${y - 32} ${x},${y - 14}S${x + 8},${y} 104,${y}`;
              return (
                <g key={unit.label} data-cable={i % 3}>
                  <path d={path} className="cable-edge" />
                  <path d={path} className="cable" />
                </g>
              );
            })}
          </svg>
          {units.map((unit, i) => (
            <section key={unit.label} className="plate rack-unit" data-cable={i % 3}>
              <h2>
                {unit.label}
                {unit.cidr && <span>{unit.cidr}</span>}
              </h2>
              <ul style={{ '--ports': unit.services.length } as React.CSSProperties}>
                {unit.services.map(({ service, latest, state }) => {
                  return (
                    <li key={service.id}>
                      <Link
                        href={`/services/${service.id}`}
                        className="port-link"
                        title={`${service.name}: ${stateLabel(state)}, ${formatLatency(latest?.latencyMs)}`}
                      >
                        <Port state={state} type={service.type} latency={latest?.latencyMs} />
                        <span className="tape">{shortName(service.name)}</span>
                        <span className="sr-only">{stateLabel(state)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <dl className="lcd">
                <div>
                  <dt>Responden</dt>
                  <dd>
                    {
                      unit.services.filter(({ state }) => state !== 'down' && state !== 'unknown')
                        .length
                    }{' '}
                    de {unit.services.length}
                  </dd>
                </div>
                <div>
                  <dt>Mediana</dt>
                  <dd>
                    {formatLatency(
                      median(unit.services.flatMap(({ latest }) => latest?.latencyMs ?? [])),
                    )}
                  </dd>
                </div>
              </dl>
            </section>
          ))}
        </div>
      </div>
      <LedToggle />
    </>
  );
}
