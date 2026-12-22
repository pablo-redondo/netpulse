import type { CheckResult } from '@netpulse/shared-types';
import { StateMark } from '@/components/state-mark';
import { formatDateTime, formatLatency } from '@/lib/format';

/** Comprobaciones en crudo: la única vista con el mensaje de error de cada fallo. */
export function ChecksTable({ checks }: { checks: CheckResult[] }) {
  if (checks.length === 0) return <p className="quiet">Todavía no hay comprobaciones.</p>;
  const hasCode = checks.some((check) => check.statusCode !== null);
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Momento</th>
            <th>Resultado</th>
            <th>Latencia</th>
            {hasCode && <th>Código</th>}
            <th>Respuesta</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((check) => (
            <tr key={check.id}>
              <td>{formatDateTime(check.timestamp, true)}</td>
              <td>
                <StateMark
                  state={check.success ? 'up' : 'down'}
                  label={check.success ? 'Correcta' : 'Fallida'}
                />
              </td>
              <td>{formatLatency(check.latencyMs)}</td>
              {hasCode && <td>{check.statusCode ?? '—'}</td>}
              <td>{check.errorMessage ?? check.details ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
