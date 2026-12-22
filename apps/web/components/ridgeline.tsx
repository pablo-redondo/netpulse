'use client';

import Link from 'next/link';
import { useMemo, useState, type PointerEvent } from 'react';
import { StateGlyph, stateLabel } from '@/components/state-mark';
import { formatDateTime, formatLatency, formatTick, type ServiceState } from '@/lib/format';
import { bucketState, median, type Bucket } from '@/lib/series';

export interface Trace {
  id: string;
  name: string;
  state: ServiceState;
  latest: number | null;
  buckets: Bucket[];
}

// Unidades del viewBox. En vertical, una fila son 10; las crestas pueden
// invadir unas cuatro filas por encima, que es lo que da el relieve.
const WIDTH = 1000;
const ROW = 10;
const PEAK = 42;
const HEADROOM = 32;
// Altura mínima de un tramo medido: separa "hay dato, y es normal" de "aquí no
// se midió", que se queda pegado a la línea base.
const FLOOR = 0.08;

interface Shape {
  area: string;
  line: string;
  marks: { d: string; bad: boolean }[];
}

/**
 * La altura es relativa a la latencia típica del propio servicio: en
 * milisegundos absolutos, un NTP de 9 ms sería una línea plana al lado de un
 * HTTP de 200. La exponencial comprime los picos grandes para que ninguno
 * llegue al techo y salga recortado.
 */
function shapeOf(buckets: Bucket[], baseline: number): Shape {
  const measured = buckets.flatMap((b) => (b.latency === null ? [] : [b.latency]));
  const typical = median(measured) ?? 1;
  const lowest = Math.min(...measured, typical);
  const step = WIDTH / buckets.length;

  const points = buckets.map((bucket, i) => {
    const rise =
      bucket.latency === null
        ? 0
        : FLOOR + (1 - FLOOR) * (1 - Math.exp((-1.3 * (bucket.latency - lowest)) / typical));
    return [(i + 0.5) * step, baseline - rise * PEAK] as const;
  });

  // Tangentes horizontales en cada punto: suaviza sin inventar picos que
  // sobrepasen el dato.
  const curve = ([x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number]) => {
    const mid = ((x0 + x1) / 2).toFixed(1);
    return `C${mid},${y0.toFixed(2)} ${mid},${y1.toFixed(2)} ${x1.toFixed(1)},${y1.toFixed(2)}`;
  };
  const line =
    `M0,${points[0][1].toFixed(2)}H${points[0][0].toFixed(1)}` +
    points.slice(1).map((point, i) => curve(points[i], point)).join('') +
    `H${WIDTH}`;

  const marks = buckets.flatMap((bucket, i) => {
    const state = bucketState(bucket);
    if (state !== 'warn' && state !== 'bad') return [];
    const [x, y] = points[i];
    const before = points[i - 1] ?? [0, y];
    const after = points[i + 1] ?? [WIDTH, y];
    return [
      {
        bad: state === 'bad',
        d: `M${before[0].toFixed(1)},${before[1].toFixed(2)}${curve(before, [x, y])}${curve([x, y], after)}`,
      },
    ];
  });

  return { area: `${line}V${baseline}H0Z`, line, marks };
}

export function Ridgeline({ traces, hours }: { traces: Trace[]; hours: number }) {
  const [active, setActive] = useState<{ row: number; bucket: number } | null>(null);
  const shapes = useMemo(
    () => traces.map((trace, i) => shapeOf(trace.buckets, HEADROOM + (i + 1) * ROW)),
    [traces],
  );
  const height = HEADROOM + traces.length * ROW + 1;
  const count = traces[0].buckets.length;
  const last = count - 1;

  const point = (event: PointerEvent<HTMLElement>, row: number) => {
    const plot = event.currentTarget.querySelector('[data-plot]')?.getBoundingClientRect();
    if (!plot) return;
    const ratio = (event.clientX - plot.left) / plot.width;
    setActive({ row, bucket: Math.min(last, Math.max(0, Math.floor(ratio * count))) });
  };

  const trace = active && traces[active.row];
  const bucket = trace && trace.buckets[active.bucket];
  const ticks = [0, 0.25, 0.5, 0.75].map((ratio) => traces[0].buckets[Math.floor(ratio * count)]);

  return (
    <figure className="ridge">
      <figcaption>
        {trace && bucket ? (
          <span className="ridge-readout">
            <strong>{trace.name}</strong>
            <span>{formatDateTime(bucket.time)}</span>
            <span>{bucket.total === 0 ? 'sin medición' : formatLatency(bucket.latency)}</span>
            {bucket.total > 0 && (
              <span>
                {bucket.ok} de {bucket.total} correctas
              </span>
            )}
          </span>
        ) : (
          <span>
            Cada línea es un servicio. Cuanto más alta la cresta, más lento respondió frente a
            su ritmo habitual; donde es plana, no se midió.
          </span>
        )}
      </figcaption>

      <div className="ridge-body" onPointerLeave={() => setActive(null)}>
        <svg
          viewBox={`0 0 ${WIDTH} ${height}`}
          preserveAspectRatio="none"
          className="ridge-plot"
          data-active={active ? '' : undefined}
          aria-hidden
        >
          {shapes.map((shape, i) => (
            <g
              key={traces[i].id}
              className={active?.row === i ? 'is-active' : undefined}
            >
              <path d={shape.area} className="ridge-area" />
              <path d={shape.line} className="ridge-line" />
              {shape.marks.map((mark) => (
                <path key={mark.d} d={mark.d} className={mark.bad ? 'ridge-bad' : 'ridge-warn'} />
              ))}
            </g>
          ))}
        </svg>
        {active && (
          <span className="ridge-cursor-track" aria-hidden>
            <span style={{ left: `${((active.bucket + 0.5) / count) * 100}%` }} />
          </span>
        )}
        <ul>
          {traces.map((item, i) => (
            <li key={item.id}>
              <Link
                href={`/services/${item.id}?hours=${hours}`}
                className={active?.row === i ? 'is-active' : undefined}
                onPointerMove={(event) => point(event, i)}
                onFocus={() => setActive({ row: i, bucket: last })}
                onBlur={() => setActive(null)}
              >
                <span className="ridge-name">
                  {item.state !== 'up' && <StateGlyph state={item.state} />}
                  <span>{item.name}</span>
                </span>
                <span data-plot />
                <span className="ridge-value">
                  {item.state === 'down' ? stateLabel('down') : formatLatency(item.latest)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className="ridge-axis" aria-hidden>
        {ticks.map((tick, i) => (
          <span key={tick.time} style={{ left: `${i * 25}%` }}>
            {formatTick(tick.time, hours)}
          </span>
        ))}
        <span className="is-now">ahora</span>
      </div>
    </figure>
  );
}
