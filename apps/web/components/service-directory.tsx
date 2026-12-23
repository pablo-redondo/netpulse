'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Sparkline } from '@/components/sparkline';
import { StateMark } from '@/components/state-mark';
import { formatLatency, formatUptime, type ServiceState } from '@/lib/format';
import type { Bucket } from '@/lib/series';

export interface DirectoryRow {
  id: string;
  name: string;
  target: string;
  type: string;
  state: ServiceState;
  uptime: number | null;
  latency: number | null;
  buckets: Bucket[];
}

const TYPES = ['HTTP', 'DNS', 'TCP', 'TLS', 'NTP'];

export function ServiceDirectory({ rows, hours }: { rows: DirectoryRow[]; hours: number }) {
  const [type, setType] = useState<string | null>(null);
  const shown = type ? rows.filter((row) => row.type === type) : rows;

  return (
    <>
      <div className="filters" role="group" aria-label="Filtrar por protocolo">
        <button type="button" aria-pressed={type === null} onClick={() => setType(null)}>
          Todos <span>{rows.length}</span>
        </button>
        {TYPES.map((name) => {
          const count = rows.filter((row) => row.type === name).length;
          return count === 0 ? null : (
            <button
              key={name}
              type="button"
              aria-pressed={type === name}
              onClick={() => setType(type === name ? null : name)}
            >
              {name} <span>{count}</span>
            </button>
          );
        })}
      </div>

      <div className="directory">
        <p className="directory-head" aria-hidden>
          <span>Servicio</span>
          <span>Estado</span>
          <span>Latencia</span>
          <span>Correctas</span>
          <span>Ahora</span>
        </p>
        <ul>
          {shown.map((row) => (
            <li key={row.id}>
              <Link href={`/services/${row.id}?hours=${hours}`}>
                <span className="directory-name">
                  <strong>{row.name}</strong>
                  <span>
                    {row.type}, {row.target}
                  </span>
                </span>
                <StateMark state={row.state} />
                <Sparkline
                  buckets={row.buckets}
                  label={`Latencia en la ventana. Disponibilidad: ${formatUptime(row.uptime)}`}
                />
                <span className="directory-number" title="Disponibilidad en la ventana">
                  {formatUptime(row.uptime)}
                </span>
                <span className="directory-number is-latency" title="Última latencia">
                  {formatLatency(row.latency)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
