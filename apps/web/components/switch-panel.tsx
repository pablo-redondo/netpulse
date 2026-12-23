'use client';

import Link from 'next/link';
import { useState } from 'react';
import { LedToggle } from '@/components/led-toggle';
import { Port } from '@/components/port';
import { stateLabel } from '@/components/state-mark';
import { formatLatency, formatUptime, shortName, type ServiceState } from '@/lib/format';

export interface PanelPort {
  id: string;
  name: string;
  type: string;
  target: string;
  state: ServiceState;
  latency: number | null;
  uptime: number | null;
}

const TYPES = ['HTTP', 'DNS', 'TCP', 'TLS', 'NTP'];

/** El frontal de un switch: un puerto por servicio, agrupados por protocolo. */
export function SwitchPanel({
  ports,
  hours,
  summary,
}: {
  ports: PanelPort[];
  hours: number;
  /** Lo que enseña la pantalla cuando no se señala ningún puerto. */
  summary: [string, string][];
}) {
  const [active, setActive] = useState<PanelPort | null>(null);
  const lines: [string, string][] = active
    ? [
        ['Estado', stateLabel(active.state)],
        ['Latencia', formatLatency(active.latency)],
        ['Correctas', formatUptime(active.uptime)],
      ]
    : summary;

  return (
    <figure className="switch">
      <div className="plate" onPointerLeave={() => setActive(null)}>
        <div className="lcd">
          <p>{active ? active.name : 'NetPulse'}</p>
          <p className="lcd-sub">{active ? active.target : 'Monitor de red'}</p>
          <dl>
            {lines.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="port-groups">
          {TYPES.map((type) => {
            const group = ports.filter((port) => port.type === type);
            if (group.length === 0) return null;
            return (
              <section
                key={type}
                data-type={type}
                style={{ '--columns': Math.ceil(group.length / 2) } as React.CSSProperties}
              >
                <h2>{type}</h2>
                <ul>
                  {group.map((port) => (
                    <li key={port.id}>
                      <Link
                        href={`/services/${port.id}?hours=${hours}`}
                        className="port-link"
                        onPointerEnter={() => setActive(port)}
                        onFocus={() => setActive(port)}
                        onBlur={() => setActive(null)}
                      >
                        <Port state={port.state} type={port.type} latency={port.latency} />
                        <span className="tape">{shortName(port.name)}</span>
                        <span className="sr-only">{stateLabel(port.state)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      <figcaption>
        <p>
          Cada puerto es un servicio: con el cable puesto, responde; vacío y en rojo, está caído. El
          LED de la derecha parpadea más despacio cuanto mayor es la latencia.
        </p>
        <LedToggle />
      </figcaption>
    </figure>
  );
}
