import Link from 'next/link';
import type { Slowdown } from '@netpulse/shared-types';
import { StateGlyph } from '@/components/state-mark';
import { formatDateTime, formatDuration, formatLatency, joinNames } from '@/lib/format';

function durationOf({ startedAt, endedAt }: Slowdown): string {
  const end = endedAt ? new Date(endedAt).getTime() : Date.now();
  return formatDuration(end - new Date(startedAt).getTime());
}

export function SlowdownList({
  slowdowns,
  showServiceName = false,
}: {
  slowdowns: Slowdown[];
  showServiceName?: boolean;
}) {
  if (slowdowns.length === 0) {
    return <p className="quiet">Ninguna registrada.</p>;
  }
  return (
    <ol className="incidents">
      {slowdowns.map((slowdown) => {
        const open = slowdown.endedAt === null;
        const duration = durationOf(slowdown);
        return (
          <li key={slowdown.id} data-open={open || undefined}>
            <time dateTime={slowdown.startedAt}>{formatDateTime(slowdown.startedAt)}</time>
            <div>
              <p>
                <StateGlyph state={open ? 'slow' : 'up'} />
                {showServiceName && (
                  <>
                    <Link href={`/services/${slowdown.serviceId}`}>{slowdown.serviceName}</Link>{' '}
                  </>
                )}
                {open ? `va lento desde hace ${duration}` : `fue lento durante ${duration}`}
              </p>
              <p className="quiet">
                Llegó a {formatLatency(slowdown.peakMs)}, cuando lo normal eran{' '}
                {formatLatency(slowdown.typicalMs)}
              </p>
              {slowdown.witnesses > 1 && (
                <p className="quiet">
                  Visto por {joinNames(slowdown.confirmedBy)}: {slowdown.confirmedBy.length} de{' '}
                  {slowdown.witnesses} sondas
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
