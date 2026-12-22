import type { HourlyStat } from '@netpulse/shared-types';
import { formatDateTime, formatLatency, formatUptime } from '@/lib/format';

/**
 * Los datos de la gráfica, en tabla: la gráfica nunca es la única vía para
 * leer un valor.
 */
export function HistoryTable({ stats }: { stats: HourlyStat[] }) {
  if (stats.length === 0) return null;
  return (
    <details className="disclosure">
      <summary>Datos de la gráfica, hora a hora</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Hora</th>
              <th>Latencia media</th>
              <th>Correctas</th>
              <th>Disponibilidad</th>
            </tr>
          </thead>
          <tbody>
            {[...stats].reverse().map((stat) => (
              <tr key={stat.id}>
                <td>{formatDateTime(stat.hourBucket)}</td>
                <td>{formatLatency(stat.avgLatencyMs)}</td>
                <td>
                  {stat.successChecks} de {stat.totalChecks}
                </td>
                <td>{formatUptime((stat.successChecks / stat.totalChecks) * 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
