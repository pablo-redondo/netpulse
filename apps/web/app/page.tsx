import Link from 'next/link';
import { ApiUnavailable } from '@/components/api-unavailable';
import { LatencyScale } from '@/components/latency-scale';
import { RangeFilter, parseRange, rangePhrase } from '@/components/range-filter';
import { Ridgeline } from '@/components/ridgeline';
import { ServiceDirectory } from '@/components/service-directory';
import { ApiUnavailableError, getDashboard, type ServiceOverview } from '@/lib/api';
import { formatCount, formatUptime, stateOf, type ServiceState } from '@/lib/format';
import { condense, toBuckets } from '@/lib/series';

const SEVERITY: Record<ServiceState, number> = { down: 0, unstable: 1, unknown: 2, up: 3 };

export default async function DashboardPage(props: PageProps<'/'>) {
  const hours = parseRange((await props.searchParams).hours);

  let overviews: ServiceOverview[];
  try {
    overviews = await getDashboard(hours);
  } catch (error) {
    if (error instanceof ApiUnavailableError) return <ApiUnavailable />;
    throw error;
  }

  const services = overviews.map(({ service, latest, uptime, history }) => ({
    id: service.id,
    name: service.name,
    target: service.target,
    type: service.type,
    state: stateOf(latest, uptime.uptimePercent),
    uptime: uptime.uptimePercent,
    latency: latest?.latencyMs ?? null,
    buckets: toBuckets(history, hours),
  }));
  const down = services.filter((service) => service.state === 'down');
  const checks = overviews.reduce((sum, o) => sum + o.uptime.totalChecks, 0);
  const correct = overviews.reduce((sum, o) => sum + o.uptime.successChecks, 0);

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-head">
            <h1>{headline(services.length, down.length)}</h1>
            <div className="hero-side">
              <p>
                {down.length > 0 && (
                  <>
                    Sin respuesta de{' '}
                    {down.map((service, i) => (
                      <span key={service.id}>
                        {i > 0 && ', '}
                        <Link href={`/services/${service.id}`}>{service.name}</Link>
                      </span>
                    ))}
                    .{' '}
                  </>
                )}
                {checks > 0
                  ? `${formatUptime((correct / checks) * 100)} de ${formatCount(checks)} comprobaciones correctas en ${rangePhrase(hours)}.`
                  : `Todavía no hay comprobaciones en ${rangePhrase(hours)}.`}
              </p>
              <RangeFilter basePath="/" hours={hours} />
            </div>
          </div>
          {services.length > 0 && (
            <Ridgeline
              hours={hours}
              traces={services.map(({ id, name, state, latency, buckets }) => ({
                id,
                name,
                state,
                latest: latency,
                buckets,
              }))}
            />
          )}
        </div>
      </section>

      {services.length > 0 && (
        <>
          <section className="section wrap">
            <h2>Servicios</h2>
            <ServiceDirectory
              hours={hours}
              rows={[...services]
                .sort((a, b) => SEVERITY[a.state] - SEVERITY[b.state])
                .map((service) => ({ ...service, buckets: condense(service.buckets, 42) }))}
            />
          </section>

          <section className="section wrap">
            <h2>Cuánto cuesta cada protocolo</h2>
            <p className="lead">
              La última latencia de cada servicio, medida desde el servidor de NetPulse en
              Oregón. A la derecha, la mediana. La escala es logarítmica.
            </p>
            <LatencyScale overviews={overviews} />
          </section>
        </>
      )}
    </>
  );
}

function headline(total: number, down: number): string {
  if (total === 0) return 'Aún no hay servicios que vigilar';
  if (down === 0) return `Los ${total} servicios responden`;
  if (down === 1) return `Un servicio de ${total} no responde`;
  return `${down} servicios de ${total} no responden`;
}
