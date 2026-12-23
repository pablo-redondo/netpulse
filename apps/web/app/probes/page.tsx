import type { Metadata } from 'next';
import { ApiUnavailable } from '@/components/api-unavailable';
import { Port } from '@/components/port';
import { StateGlyph } from '@/components/state-mark';
import { ApiUnavailableError, getProbes } from '@/lib/api';
import { describeProbe, PROBE_GLYPH, PROBE_LABEL } from '@/lib/probes';

export const metadata: Metadata = {
  title: 'Sondas',
  description: 'Los puntos desde los que NetPulse mide, y cómo deciden entre todos qué está caído.',
};

function headline(voting: number): string {
  if (voting === 0) return 'Ninguna sonda está midiendo';
  if (voting === 1) return 'Un solo punto de vista';
  return `${voting} puntos de vista`;
}

/** Qué pasa según lo que vote cada sonda: true responde, false no responde. */
const CASES: { votes: boolean[]; verdict: string; why: string }[] = [
  {
    votes: [false, true, true],
    verdict: 'No es una caída',
    why: 'Falla el camino desde una sonda, no el servicio.',
  },
  {
    votes: [false, false, true],
    verdict: 'Es una caída',
    why: 'La mayoría no llega. Se abre el incidente y sale el aviso.',
  },
  {
    votes: [false, true],
    verdict: 'Empate, no se toca nada',
    why: 'Con dos sondas tienen que coincidir. Un incidente abierto sigue abierto.',
  },
];

export default async function ProbesPage() {
  let probes;
  try {
    probes = await getProbes();
  } catch (error) {
    if (error instanceof ApiUnavailableError) return <ApiUnavailable />;
    throw error;
  }
  const voting = probes.filter((probe) => probe.state === 'online').length;

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-head">
            <div>
              <h1>{headline(voting)}</h1>
              <p className="hero-lead">
                Si algo no responde, puede estar caído o puede fallar la conexión de quien
                pregunta. Preguntando desde varios sitios se distingue.
              </p>
            </div>
          </div>
          <ul className="probes">
            {probes.map((probe) => (
              <li key={probe.id} className="plate">
                <Port state={PROBE_GLYPH[probe.state]} type="" />
                <p className="probe-state">
                  <StateGlyph state={PROBE_GLYPH[probe.state]} />
                  {PROBE_LABEL[probe.state]}
                </p>
                <h2>{probe.name}</h2>
                {probe.location && <p>{probe.location}</p>}
                <p className="probe-note">{describeProbe(probe)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section wrap">
        <h2>Cómo se decide que algo está caído</h2>
        <ul className="cases">
          {CASES.map(({ votes, verdict, why }) => (
            <li key={verdict}>
              <span
                className="case-votes"
                role="img"
                aria-label={`${votes.filter((vote) => !vote).length} de ${votes.length} sondas no llegan`}
              >
                {votes.map((vote, i) => (
                  <Port key={i} state={vote ? 'up' : 'down'} type="" />
                ))}
              </span>
              <h3>{verdict}</h3>
              <p>{why}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="section wrap">
        <h2>Quién no vota</h2>
        <div className="columns">
          <div>
            <h3>La que se ha quedado sin red</h3>
            <p>
              Si a una sonda le falla casi todo a la vez, es más probable un router apagado que una
              caída de empresas distintas. Sus medidas se guardan, pero no cuentan.
            </p>
          </div>
          <div>
            <h3>La que no da señales</h3>
            <p>
              A la hora y media de silencio deja de votar. Cuando vuelve, entrega lo que midió
              mientras tanto y recupera el voto.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
