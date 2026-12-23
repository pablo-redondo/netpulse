import type { Metadata } from 'next';
import Link from 'next/link';
import { ApiUnavailable } from '@/components/api-unavailable';
import { AvailabilityStrip } from '@/components/availability-strip';
import { IncidentList } from '@/components/incident-list';
import { SlowdownList } from '@/components/slowdown-list';
import { StateGlyph, stateLabel } from '@/components/state-mark';
import { ApiUnavailableError, getDashboard, getRecentIncidents, getSlowdowns } from '@/lib/api';
import {
  formatRelative,
  formatUptime,
  joinNames,
  SEVERITY,
  stateOf,
  worstState,
  type ServiceState,
} from '@/lib/format';
import { toBuckets } from '@/lib/series';

export const metadata: Metadata = {
  title: 'Estado',
  description: 'Estado actual de los servicios monitorizados y últimas caídas.',
};

const VERDICT: Record<ServiceState, string> = {
  up: 'Todo funciona',
  slow: 'Funciona, pero algo va lento',
  unstable: 'Funciona, con altibajos',
  down: 'Hay una caída en curso',
  unknown: 'Sin datos todavía',
};

/** Página para compartir: el veredicto se lee en el color antes que en el texto. */
export default async function StatusPage() {
  let data;
  try {
    data = await Promise.all([getDashboard(24), getRecentIncidents(15), getSlowdowns(10)]);
  } catch (error) {
    if (error instanceof ApiUnavailableError) return <ApiUnavailable />;
    throw error;
  }
  const [overviews, incidents, slowdowns] = data;

  const services = overviews.map(({ service, latest, consensus, uptime, history, slowdown }) => ({
    id: service.id,
    name: service.name,
    state: stateOf(latest, uptime.uptimePercent, consensus, slowdown),
    uptime: uptime.uptimePercent,
    checkedAt: latest?.timestamp ?? '',
    buckets: toBuckets(history, 24),
  }));
  const verdict = worstState(services.map((service) => service.state));
  const named = (state: ServiceState) =>
    services.filter((service) => service.state === state).map((service) => service.name);
  const down = named('down');
  const unstable = named('unstable');
  const slow = named('slow');
  const summary = [
    down.length > 0 && `${joinNames(down)} no ${down.length === 1 ? 'responde' : 'responden'}.`,
    unstable.length > 0 &&
      `${joinNames(unstable)} ${unstable.length === 1 ? 'falla' : 'fallan'} a ratos o desde algún sitio.`,
    slow.length > 0 &&
      `${joinNames(slow)} ${slow.length === 1 ? 'tarda' : 'tardan'} mucho más de lo normal.`,
    down.length + unstable.length + slow.length === 0
      ? `${services.length} servicios vigilados, sin fallos reseñables en las últimas 24 horas.`
      : `El resto va bien.`,
  ].filter(Boolean);
  const newest = services
    .map((service) => service.checkedAt)
    .sort()
    .at(-1);

  return (
    <>
      <section className="hero" data-tone={verdict}>
        <div className="wrap">
          <div className="hero-head">
            <div>
              <h1>{VERDICT[verdict]}</h1>
              <p className="hero-lead">
                {summary.join(' ')}
                {newest && ` Última comprobación ${formatRelative(newest)}.`}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section wrap">
        <h2>Últimas 24 horas</h2>
        <ul className="status-grid">
          {services
            .toSorted((a, b) => SEVERITY[a.state] - SEVERITY[b.state])
            .map((service) => (
              <li key={service.id}>
                <Link href={`/services/${service.id}`}>
                  <span className="status-name">
                    <StateGlyph state={service.state} />
                    {service.name}
                    <span className="sr-only">{stateLabel(service.state)}</span>
                  </span>
                  <span className="status-uptime">{formatUptime(service.uptime)}</span>
                  <AvailabilityStrip
                    buckets={service.buckets}
                    label={`Disponibilidad hora a hora: ${formatUptime(service.uptime)} en total`}
                  />
                </Link>
              </li>
            ))}
        </ul>
      </section>

      <div className="section wrap pair">
        <section>
          <h2>Últimas caídas</h2>
          <IncidentList incidents={incidents} showServiceName />
        </section>
        <section>
          <h2>Últimas ralentizaciones</h2>
          <SlowdownList slowdowns={slowdowns} showServiceName />
        </section>
      </div>
    </>
  );
}
