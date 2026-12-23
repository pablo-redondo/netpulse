import Link from 'next/link';
import { ApiUnavailable } from '@/components/api-unavailable';
import { CheckPath } from '@/components/check-path';
import { LatencyScale } from '@/components/latency-scale';
import { RangeFilter, parseRange, rangePhrase } from '@/components/range-filter';
import { ServiceDirectory } from '@/components/service-directory';
import { SwitchPanel } from '@/components/switch-panel';
import { ApiUnavailableError, getDashboard, type ServiceOverview } from '@/lib/api';
import { formatRelative, formatUptime, joinNames, SEVERITY, stateOf } from '@/lib/format';
import { toBuckets } from '@/lib/series';

export default async function DashboardPage(props: PageProps<'/'>) {
  const hours = parseRange((await props.searchParams).hours);

  let overviews: ServiceOverview[];
  try {
    overviews = await getDashboard(hours);
  } catch (error) {
    if (error instanceof ApiUnavailableError) return <ApiUnavailable />;
    throw error;
  }

  const services = overviews.map(({ service, latest, consensus, uptime, history, slowdown }) => ({
    id: service.id,
    name: service.name,
    target: service.target,
    type: service.type,
    state: stateOf(latest, uptime.uptimePercent, consensus, slowdown),
    uptime: uptime.uptimePercent,
    latency: latest?.latencyMs ?? null,
    buckets: toBuckets(history, hours),
  }));
  const down = services.filter((service) => service.state === 'down');
  const slow = services.filter((service) => service.state === 'slow');
  const newest = overviews
    .map(({ latest }) => latest?.timestamp ?? '')
    .sort()
    .at(-1);
  const checks = overviews.reduce((sum, o) => sum + o.uptime.totalChecks, 0);
  const correct = overviews.reduce((sum, o) => sum + o.uptime.successChecks, 0);

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-head">
            <div>
              <h1>{headline(services.length, down.length)}</h1>
              <p className="hero-lead">
                NetPulse comprueba cada cinco minutos si siguen en pie unos cuantos servicios
                públicos de internet.{' '}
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
                {slow.length > 0 &&
                  `${slow.length === 1 ? 'Va más lento' : 'Van más lentos'} de lo normal: ${joinNames(slow.map((service) => service.name))}. `}
                {checks === 0 && `Todavía no hay comprobaciones en ${rangePhrase(hours)}.`}
              </p>
            </div>
            <RangeFilter basePath="/" hours={hours} />
          </div>
          {services.length > 0 && (
            <SwitchPanel
              hours={hours}
              ports={services}
              summary={[
                ['Responden', `${services.length - down.length} de ${services.length}`],
                ['Correctas', checks > 0 ? formatUptime((correct / checks) * 100) : '—'],
                ['Última', newest ? formatRelative(newest) : '—'],
              ]}
            />
          )}
        </div>
      </section>

      {services.length > 0 && (
        <>
          <section className="section wrap">
            <h2>Servicios</h2>
            <p className="lead">
              La gráfica es la latencia de cada uno en {rangePhrase(hours)}, a su propia escala. Los
              huecos son horas sin medir.
            </p>
            <ServiceDirectory
              hours={hours}
              rows={[...services].sort((a, b) => SEVERITY[a.state] - SEVERITY[b.state])}
            />
          </section>

          <section className="section wrap">
            <h2>Qué pasa en cada ronda</h2>
            <CheckPath />
          </section>

          <section className="section wrap">
            <h2>Cuánto cuesta cada protocolo</h2>
            <p className="lead">
              La última latencia de cada servicio. A la derecha, la mediana. La escala es
              logarítmica.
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
