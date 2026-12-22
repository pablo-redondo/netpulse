import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApiUnavailable } from '@/components/api-unavailable';
import { ChecksTable } from '@/components/checks-table';
import { HistoryTable } from '@/components/history-table';
import { IncidentList } from '@/components/incident-list';
import { LatencyChart } from '@/components/latency-chart';
import { ProbeViews } from '@/components/probe-views';
import { ProtocolExchange } from '@/components/protocol-exchange';
import { RangeFilter, parseRange, rangePhrase } from '@/components/range-filter';
import { SlowdownList } from '@/components/slowdown-list';
import { StateMark } from '@/components/state-mark';
import {
  ApiUnavailableError,
  getHistory,
  getRecentChecks,
  getService,
  getServiceIncidents,
  getServiceProbes,
  getSlowdowns,
  getStatus,
  getUptime,
} from '@/lib/api';
import {
  formatCount,
  formatDateTime,
  formatLatency,
  formatRelative,
  formatUptime,
  stateOf,
} from '@/lib/format';
import { median, toBuckets } from '@/lib/series';

const loadService = cache(getService);

export async function generateMetadata(props: PageProps<'/services/[id]'>): Promise<Metadata> {
  try {
    return { title: (await loadService((await props.params).id)).name };
  } catch {
    return {};
  }
}

export default async function ServiceDetailPage(props: PageProps<'/services/[id]'>) {
  const { id } = await props.params;
  const hours = parseRange((await props.searchParams).hours);

  let data;
  try {
    data = await Promise.all([
      loadService(id),
      getStatus(id),
      getUptime(id, hours),
      getHistory(id, hours),
      getRecentChecks(id, 20),
      getServiceIncidents(id, 10),
      // La web y la API se despliegan por separado: si esta aún no conoce las
      // sondas, la página sale igualmente, sin esa sección.
      getServiceProbes(id, hours).catch(() => null),
      getSlowdowns(10, id),
    ]);
  } catch (error) {
    if (!(error instanceof ApiUnavailableError)) throw error;
    // getJson envuelve también los 404: un id inexistente no es una caída.
    if (error.cause instanceof Error && error.cause.message.startsWith('404')) notFound();
    return <ApiUnavailable />;
  }
  const [service, latest, uptime, history, checks, incidents, views, slowdowns] = data;

  const slowdown = slowdowns.find((item) => item.endedAt === null);
  const state = stateOf(latest, uptime.uptimePercent, views?.consensus, slowdown);
  const baseline = views?.probes.find((view) => view.isLatencyReference)?.baseline ?? null;
  const measured = history.filter((stat) => stat.avgLatencyMs !== null);
  const typical = median(measured.map((stat) => stat.avgLatencyMs as number));
  const slowest = measured.reduce<(typeof measured)[number] | null>(
    (worst, stat) => ((stat.avgLatencyMs ?? 0) > (worst?.avgLatencyMs ?? 0) ? stat : worst),
    null,
  );

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <Link href="/" className="back">
            Todos los servicios
          </Link>
          <div className="hero-head">
            <div>
              <h1>{service.name}</h1>
              <p className="hero-target">
                <StateMark state={state} />
                <span>
                  {service.type}, {service.target}
                </span>
              </p>
            </div>
            <div className="hero-side">
              <p className="hero-figure">
                {state === 'down' ? 'Sin respuesta' : formatLatency(latest?.latencyMs)}
                <span>{latest ? formatRelative(latest.timestamp) : 'sin comprobaciones aún'}</span>
              </p>
              <RangeFilter basePath={`/services/${service.id}`} hours={hours} />
            </div>
          </div>
          <LatencyChart buckets={toBuckets(history, hours)} hours={hours} baseline={baseline} />
        </div>
      </section>

      <dl className="figures wrap">
        <div>
          <dt>Disponibilidad en {rangePhrase(hours)}</dt>
          <dd>{formatUptime(uptime.uptimePercent)}</dd>
        </div>
        <div>
          <dt>Comprobaciones fallidas</dt>
          <dd>
            {uptime.totalChecks - uptime.successChecks}
            <span> de {formatCount(uptime.totalChecks)}</span>
          </dd>
        </div>
        <div>
          <dt>Latencia habitual</dt>
          <dd>{formatLatency(typical)}</dd>
        </div>
        <div>
          <dt>Peor hora{slowest && `, el ${formatDateTime(slowest.hourBucket)}`}</dt>
          <dd>{formatLatency(slowest?.avgLatencyMs)}</dd>
        </div>
      </dl>

      {views && (
        <section className="section wrap">
          <ProbeViews views={views} />
        </section>
      )}

      <section className="section wrap">
        <ProtocolExchange service={service} latest={latest} />
      </section>

      <section className="section wrap split">
        <div>
          <div className="section-head">
            <h2>Últimas comprobaciones</h2>
            <a href={`/services/${service.id}/export?hours=${hours}`} className="button">
              Descargar histórico en CSV
            </a>
          </div>
          <ChecksTable
            checks={checks}
            probeNames={new Map(views?.probes.map(({ probe }) => [probe.id, probe.name]))}
          />
          <HistoryTable stats={history} />
        </div>
        <div>
          <h2>Caídas</h2>
          <IncidentList incidents={incidents} />
          <h2 className="stacked">Ralentizaciones</h2>
          <SlowdownList slowdowns={slowdowns} />
        </div>
      </section>
    </>
  );
}
