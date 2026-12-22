import type { Metadata } from 'next';
import { ApiUnavailable } from '@/components/api-unavailable';
import { MetroMap } from '@/components/metro-map';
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
          <h1>La red como un plano de metro</h1>
          {/* El aviso va antes del plano: hay que saber qué se está viendo
              antes de interpretarlo. */}
          <div className="hero-side">
            <p>
              Las VLAN, las subredes y el router son ilustrativos y están asignados a mano:
              NetPulse no escanea ni descubre redes. El estado de cada estación sí es real.
            </p>
          </div>
        </div>
        <MetroMap overviews={overviews} />
      </div>
    </section>
  );
}
