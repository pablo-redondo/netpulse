import { bucketState, type Bucket } from '@/lib/series';

const HEIGHT = 32;

/** Latencia en miniatura. Los huecos son horas sin medir; abajo, los fallos. */
export function Sparkline({ buckets, label }: { buckets: Bucket[]; label: string }) {
  const top = Math.max(1, ...buckets.map((bucket) => bucket.latency ?? 0)) * 1.1;
  return (
    <svg
      viewBox={`0 0 ${buckets.length} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="spark"
      role="img"
      aria-label={label}
    >
      {buckets.map((bucket, i) => {
        const state = bucketState(bucket);
        const height = ((bucket.latency ?? 0) / top) * HEIGHT;
        return (
          <g key={bucket.time}>
            {bucket.latency !== null && (
              <rect x={i} y={HEIGHT - height} width="0.86" height={height} />
            )}
            {(state === 'warn' || state === 'bad') && (
              <rect
                x={i}
                y={state === 'bad' ? 0 : HEIGHT - 9}
                width="0.86"
                height={state === 'bad' ? HEIGHT : 9}
                className={`is-${state}`}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
