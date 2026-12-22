import { formatDateTime } from '@/lib/format';
import { bucketState, type Bucket } from '@/lib/series';

/**
 * Un segmento por tramo. El fallo se marca también con la altura, no solo con
 * el color, y el porcentaje exacto va siempre escrito al lado.
 */
export function AvailabilityStrip({ buckets, label }: { buckets: Bucket[]; label: string }) {
  return (
    <span className="strip" role="img" aria-label={label}>
      {buckets.map((bucket) => (
        <span
          key={bucket.time}
          className={`is-${bucketState(bucket)}`}
          title={`${formatDateTime(bucket.time)}: ${
            bucket.total === 0
              ? 'sin comprobaciones'
              : `${bucket.ok} de ${bucket.total} correctas`
          }`}
        />
      ))}
    </span>
  );
}
