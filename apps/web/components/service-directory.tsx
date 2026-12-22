'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AvailabilityStrip } from '@/components/availability-strip';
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

      <ul className="directory">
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
              <AvailabilityStrip
                buckets={row.buckets}
                label={`Disponibilidad por tramos: ${formatUptime(row.uptime)} en total`}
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
    </>
  );
}
