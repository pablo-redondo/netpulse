import type { Metadata } from 'next';
import type { IncidentReport } from '@netpulse/shared-types';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApiUnavailable } from '@/components/api-unavailable';
import { IncidentList } from '@/components/incident-list';
import { ProbeLanes } from '@/components/probe-lanes';
import { StateGlyph } from '@/components/state-mark';
import { ApiUnavailableError, getIncidentReport } from '@/lib/api';
import { formatDateTime, formatDuration, joinNames, type ServiceState } from '@/lib/format';

const loadReport = cache(getIncidentReport);

export async function generateMetadata(props: PageProps<'/incidents/[id]'>): Promise<Metadata> {
  try {
    const { service } = await loadReport((await props.params).id);
    return { title: `Caída de ${service.name}` };
  } catch {
    return {};
  }
}

const elapsed = (from: string, to: string) => new Date(to).getTime() - new Date(from).getTime();

/**
 * Se mide cada pocos minutos, así que la duración exacta no se conoce: está
 * entre lo que se vio fallar seguro y lo que cabe entre dos respuestas buenas.
 */
function durationOf(report: IncidentReport): string {
  const { lastSuccessAt, firstFailureAt, lastFailureAt, recoveredAt, incident } = report;
  if (!lastSuccessAt || !firstFailureAt || !lastFailureAt || !recoveredAt) {
    return formatDuration(elapsed(incident.startedAt, incident.resolvedAt ?? report.to));
  }
  const least = formatDuration(elapsed(firstFailureAt, lastFailureAt));
  const most = formatDuration(elapsed(lastSuccessAt, recoveredAt));
  return least === most ? least : `entre ${least} y ${most}`;
}

interface Event {
  at: string;
  state: ServiceState;
  text: string;
}

function eventsOf({ incident, lanes, lastSuccessAt }: IncidentReport): Event[] {
  const events: Event[] = [];
  const add = (at: string | null, state: ServiceState, text: string) => {
    if (at) events.push({ at, state, text });
  };
  add(lastSuccessAt, 'up', 'Última respuesta correcta antes de la caída');
  for (const lane of lanes) {
    add(lane.firstFailureAt, 'down', `No responde desde ${lane.probeName}`);
    add(lane.recoveredAt, 'up', `Responde otra vez desde ${lane.probeName}`);
  }
  add(
    incident.startedAt,
    'down',
    incident.witnesses > 1
      ? `Lo confirman ${incident.confirmedBy.length} de ${incident.witnesses} sondas y se abre el incidente`
      : 'Se abre el incidente',
  );
  add(incident.resolvedAt, 'up', 'La mayoría lo ve bien y se cierra el incidente');
  return events.sort((a, b) => elapsed(b.at, a.at));
}

export default async function IncidentPage(props: PageProps<'/incidents/[id]'>) {
  let report;
  try {
    report = await loadReport((await props.params).id);
  } catch (error) {
    if (!(error instanceof ApiUnavailableError)) throw error;
    if (error.cause instanceof Error && error.cause.message.startsWith('404')) notFound();
    return <ApiUnavailable />;
  }
  const { incident, service, errors, related, lanes } = report;
  const open = incident.resolvedAt === null;

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <Link href={`/services/${service.id}`} className="back">
            {service.name}
          </Link>
          <div className="hero-head">
            <div>
              <h1>{open ? `${service.name} no responde` : `Caída de ${service.name}`}</h1>
              <p className="hero-target">
                <span>{formatDateTime(incident.startedAt)}</span>
                <span>
                  {service.type}, {service.target}
                </span>
              </p>
            </div>
            <div className="hero-side">
              <p>
                {open ? 'Lleva caído ' : 'Estuvo caído '}
                <strong>{durationOf(report)}</strong>.{' '}
                {incident.witnesses > 1 &&
                  `Lo confirmaron ${joinNames(incident.confirmedBy)}, de ${incident.witnesses} sondas que votaban.`}
              </p>
            </div>
          </div>
          {lanes.length > 0 ? (
            <ProbeLanes report={report} />
          ) : (
            <p className="chart-empty">Ya no quedan comprobaciones guardadas de esas horas.</p>
          )}
        </div>
      </section>

      <section className="section wrap split">
        <div>
          <h2>Qué pasó, en orden</h2>
          <ol className="events">
            {eventsOf(report).map((event) => (
              <li key={event.at + event.text}>
                <time dateTime={event.at}>{formatDateTime(event.at, true)}</time>
                <span>
                  <StateGlyph state={event.state} />
                  {event.text}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h2>Errores</h2>
          {errors.length === 0 ? (
            <p className="quiet">No hay ninguno guardado.</p>
          ) : (
            <ul className="errors">
              {errors.map((error) => (
                <li key={error.message}>
                  <code>{error.message}</code>
                  <span className="quiet">
                    {error.count === 1 ? 'Una vez' : `${error.count} veces`}, desde{' '}
                    {joinNames(error.probes)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="section wrap">
        <h2>Qué más cayó a la vez</h2>
        {related.length === 0 ? (
          <p className="quiet">Ningún otro servicio de los vigilados.</p>
        ) : (
          <>
            <p className="lead related-lead">
              Empezaron con menos de diez minutos de diferencia, así que pueden tener la misma causa.
            </p>
            <IncidentList incidents={related} showServiceName />
          </>
        )}
      </section>
    </>
  );
}
