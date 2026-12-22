import type { ServiceProbes } from '@netpulse/shared-types';
import { StateMark } from '@/components/state-mark';
import { formatLatency, formatRelative, formatUptime } from '@/lib/format';
import { describeConsensus, PROBE_GLYPH, PROBE_LABEL } from '@/lib/probes';

/** El mismo servicio visto desde cada punto de medida. */
export function ProbeViews({ views }: { views: ServiceProbes }) {
  return (
    <>
      <h2>Desde dónde se ve</h2>
      <p className="lead">{describeConsensus(views.consensus)}</p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Sonda</th>
              <th>Lo que ve</th>
              <th>Latencia media</th>
              <th>Lo normal</th>
              <th>Disponibilidad</th>
              <th>Último dato</th>
            </tr>
          </thead>
          <tbody>
            {views.probes.map(({ probe, vote, ...stats }) => (
              <tr key={probe.id}>
                <td>
                  <strong>{probe.name}</strong>
                  {probe.location && `, ${probe.location}`}
                </td>
                <td>
                  {probe.state === 'online' && vote ? (
                    <StateMark
                      state={vote.success ? 'up' : 'down'}
                      label={vote.success ? 'Responde' : 'No responde'}
                    />
                  ) : (
                    <StateMark
                      state={PROBE_GLYPH[probe.state]}
                      label={probe.state === 'online' ? 'Sin datos' : PROBE_LABEL[probe.state]}
                    />
                  )}
                </td>
                <td>
                  {formatLatency(stats.avgLatencyMs)}
                  {stats.isLatencyReference && views.probes.length > 1 && (
                    <span className="quiet"> (la de la gráfica)</span>
                  )}
                </td>
                <td>{stats.baseline ? formatLatency(stats.baseline.typicalMs) : 'Aprendiendo'}</td>
                <td>{formatUptime(stats.uptimePercent)}</td>
                <td>{vote ? formatRelative(vote.measuredAt) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
