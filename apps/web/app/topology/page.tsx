import type { Metadata } from 'next';
import { ApiUnavailable } from '@/components/api-unavailable';
import { Rack } from '@/components/rack';
import { ApiUnavailableError, getDashboard, type ServiceOverview } from '@/lib/api';

export const metadata: Metadata = { title: 'Topología' };

export default async function TopologyPage() {
  let overviews: ServiceOverview[];
  try {
    overviews = await getDashboard(24);
  } catch (error) {
    if (error instanceof ApiUnavailableError) return <ApiUnavailable />;
    throw error;
  }

  return (
    <section className="hero is-full">
      <div className="wrap">
        <div className="hero-head">
          <div>
            <h1>La red, en un rack</h1>
          {/* El aviso va antes del dibujo: hay que saber qué se está viendo
              antes de interpretarlo. */}
            <p className="hero-lead">
              Las VLAN, las subredes y el router son ilustrativos y están asignados a mano:
              NetPulse no escanea ni descubre redes. El estado de cada puerto sí es real.
            </p>
          </div>
        </div>
        <Rack overviews={overviews} />
      </div>
    </section>
  );
}
