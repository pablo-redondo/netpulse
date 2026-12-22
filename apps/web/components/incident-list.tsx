import Link from 'next/link';
import type { Incident } from '@netpulse/shared-types';
import { StateGlyph } from '@/components/state-mark';
import { formatDateTime, formatDuration, joinNames } from '@/lib/format';

function durationOf(incident: Incident): string {
  const end = incident.resolvedAt ? new Date(incident.resolvedAt).getTime() : Date.now();
  return formatDuration(end - new Date(incident.startedAt).getTime());
}

export function IncidentList({
  incidents,
  showServiceName = false,
}: {
  incidents: Incident[];
  showServiceName?: boolean;
}) {
  if (incidents.length === 0) {
    return <p className="quiet">Ninguna caída registrada.</p>;
  }
  return (
    <ol className="incidents">
      {incidents.map((incident) => {
        const open = incident.resolvedAt === null;
        const duration = durationOf(incident);
        return (
          <li key={incident.id} data-open={open || undefined}>
            <time dateTime={incident.startedAt}>{formatDateTime(incident.startedAt)}</time>
            <div>
              <p>
                <StateGlyph state={open ? 'down' : 'up'} />
                {showServiceName && (
                  <>
                    <Link href={`/services/${incident.serviceId}`}>{incident.serviceName}</Link>{' '}
                  </>
                )}
                {open ? `sigue sin responder, desde hace ${duration}` : `recuperado tras ${duration}`}
              </p>
              {incident.confirmedBy?.length > 0 && incident.witnesses > 1 && (
                <p className="quiet">
                  Confirmado por {joinNames(incident.confirmedBy)}: {incident.confirmedBy.length} de{' '}
                  {incident.witnesses} sondas
                </p>
              )}
              {incident.cause && <p className="quiet">{incident.cause}</p>}
              <p>
                <Link href={`/incidents/${incident.id}`} className="report-link">
                  Ver qué pasó
                  <span className="sr-only">
                    {' '}
                    en {incident.serviceName} el {formatDateTime(incident.startedAt)}
                  </span>
                </Link>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
