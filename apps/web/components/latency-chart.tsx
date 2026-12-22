'use client';

import type { LatencyBaseline } from '@netpulse/shared-types';
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatDateTime, formatLatency, formatTick } from '@/lib/format';
import { bucketState, type Bucket } from '@/lib/series';

const WIDTH = 1000;
const HEIGHT = 300;

/** Marcas redondas que siempre cubren el máximo. */
function niceTicks(max: number): number[] {
  const raw = Math.max(max, 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((n) => n * magnitude >= raw) ?? 10) * magnitude;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => Number((i * step).toFixed(3)));
}

export function LatencyChart({
  buckets,
  hours,
  baseline,
}: {
  buckets: Bucket[];
  hours: number;
  baseline: LatencyBaseline | null;
}) {
  const [active, setActive] = useState<number | null>(null);

  const { ticks, top, segments, singles } = useMemo(() => {
    const highest = Math.max(0, ...buckets.map((b) => b.latency ?? 0));
    const tickValues = niceTicks(highest);
    const scaleTop = tickValues[tickValues.length - 1] || 1;
    const at = (i: number) =>
      [((i + 0.5) / buckets.length) * WIDTH, HEIGHT - ((buckets[i].latency ?? 0) / scaleTop) * HEIGHT] as const;

    // Un trazo por tramo continuo: la línea se corta donde no hubo medición
    // en vez de unir los extremos del hueco.
    const runs: number[][] = [];
    buckets.forEach((bucket, i) => {
      if (bucket.latency === null) return;
      const current = runs[runs.length - 1];
      if (current && current[current.length - 1] === i - 1) current.push(i);
      else runs.push([i]);
    });
    return {
      ticks: tickValues,
      top: scaleTop,
      segments: runs
        .filter((run) => run.length > 1)
        .map((run) => {
          const line = run
            .map((i, n) => `${n ? 'L' : 'M'}${at(i)[0].toFixed(1)},${at(i)[1].toFixed(1)}`)
            .join('');
          return {
            line,
            area: `${line}L${at(run[run.length - 1])[0].toFixed(1)},${HEIGHT}L${at(run[0])[0].toFixed(1)},${HEIGHT}Z`,
          };
        }),
      singles: runs.filter((run) => run.length === 1).map(([i]) => i),
    };
  }, [buckets]);

  if (buckets.every((bucket) => bucket.total === 0)) {
    return (
      <p className="chart-empty">
        No hay mediciones en esta ventana. El histórico se llena con una comprobación cada cinco
        minutos mientras el servidor está despierto.
      </p>
    );
  }

  const last = buckets.length - 1;
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * buckets.length);
    setActive(Math.min(last, Math.max(0, index)));
  };
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    setActive((current) => Math.min(last, Math.max(0, (current ?? last) + delta)));
  };

  const left = (i: number) => ((i + 0.5) / buckets.length) * 100;
  const y = (latency: number) => 100 - (latency / top) * 100;
  // El límite solo se dibuja si cabe: estirar la escala para enseñarlo
  // aplastaría la curva.
  const norms = baseline
    ? [
        { label: 'Lo normal,', value: baseline.typicalMs, limit: false },
        { label: 'Lento a partir de', value: baseline.limitMs, limit: true },
      ].filter((norm) => norm.value < top)
    : [];
  const selected = active === null ? null : buckets[active];

  return (
    <div className="chart">
      {norms.length > 0 && (
        <p className="chart-legend">
          {norms.map((norm) => (
            <span key={norm.label} className={norm.limit ? 'is-limit' : undefined}>
              {norm.label} {formatLatency(norm.value)}
            </span>
          ))}
        </p>
      )}
      <div
        className="chart-plot"
        tabIndex={0}
        role="img"
        aria-label="Latencia media a lo largo del tiempo. Los valores exactos están en la tabla de más abajo."
        onPointerMove={move}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((current) => current ?? last)}
        onBlur={() => setActive(null)}
        onKeyDown={key}
      >
        {ticks.map((tick) => (
          <span key={tick} className="chart-tick" style={{ top: `${y(tick)}%` }}>
            <span>{formatLatency(tick)}</span>
          </span>
        ))}
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden>
          {segments.map((segment) => (
            <g key={segment.line}>
              <path d={segment.area} className="chart-area" />
              <path d={segment.line} className="chart-line" />
            </g>
          ))}
        </svg>
        {norms.map((norm) => (
          <span
            key={norm.label}
            className={norm.limit ? 'chart-norm is-limit' : 'chart-norm'}
            style={{ top: `${y(norm.value)}%` }}
          />
        ))}
        {singles.map((i) => (
          <span
            key={i}
            className="chart-dot"
            style={{ left: `${left(i)}%`, top: `${y(buckets[i].latency ?? 0)}%` }}
          />
        ))}
        {buckets.map((bucket, i) => {
          const state = bucketState(bucket);
          return state === 'warn' || state === 'bad' ? (
            <span
              key={bucket.time}
              className={`chart-fail is-${state}`}
              style={{ left: `${(i / buckets.length) * 100}%`, width: `${100 / buckets.length}%` }}
            />
          ) : null;
        })}
        {active !== null && selected && (
          <>
            <span className="chart-cursor" style={{ left: `${left(active)}%` }} />
            {selected.latency !== null && (
              <span
                className="chart-dot is-active"
                style={{ left: `${left(active)}%`, top: `${y(selected.latency)}%` }}
              />
            )}
            <span
              className="chart-tip"
              data-side={left(active) > 60 ? 'left' : 'right'}
              style={{ left: `${left(active)}%` }}
            >
              <strong>{selected.total === 0 ? 'Sin medición' : formatLatency(selected.latency)}</strong>
              <span>{formatDateTime(selected.time)}</span>
              {selected.total > 0 && (
                <span>
                  {selected.ok} de {selected.total} correctas
                </span>
              )}
            </span>
          </>
        )}
      </div>
      <div className="chart-axis" aria-hidden>
        {[0, 0.25, 0.5, 0.75].map((ratio) => (
          <span key={ratio} style={{ left: `${ratio * 100}%` }}>
            {formatTick(buckets[Math.floor(ratio * buckets.length)].time, hours)}
          </span>
        ))}
        <span className="is-now">ahora</span>
      </div>
    </div>
  );
}
