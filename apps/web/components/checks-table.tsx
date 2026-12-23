import type { CheckResult } from '@netpulse/shared-types';
import { StateMark } from '@/components/state-mark';
import { formatDateTime, formatLatency } from '@/lib/format';

/** Comprobaciones en crudo: la única vista con el mensaje de error de cada fallo. */
export function ChecksTable({
  checks,
  probeNames,
}: {
  checks: CheckResult[];
  probeNames: Map<string, string>;
}) {
  if (checks.length === 0) return <p className="quiet">Todavía no hay comprobaciones.</p>;
  const hasCode = checks.some((check) => check.statusCode !== null);
  const severalProbes = new Set(checks.map((check) => check.probeId)).size > 1;
  return (
    <div className="table-scroll is-log">
      <table>
        <thead>
          <tr>
            <th>Momento</th>
            {severalProbes && <th>Sonda</th>}
            <th>Resultado</th>
            <th>Latencia</th>
            {hasCode && <th>Código</th>}
            <th>Respuesta</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((check) => (
            <tr key={check.id}>
              <td className="log-time">{formatDateTime(check.timestamp, true)}</td>
              {severalProbes && <td className="log-probe">{probeNames.get(check.probeId) ?? 'Retirada'}</td>}
              <td className="log-state">
                {check.trusted === false ? (
                  <StateMark state="unknown" label="Descartada" />
                ) : (
                  <StateMark
                    state={check.success ? 'up' : 'down'}
                    label={check.success ? 'Correcta' : 'Fallida'}
                  />
                )}
              </td>
              <td className="log-latency">{formatLatency(check.latencyMs)}</td>
              {hasCode && <td className="log-code">{check.statusCode ?? '—'}</td>}
              <td className="log-answer">
                {check.trusted === false
                  ? 'La sonda estaba sin conexión'
                  : (check.errorMessage ?? check.details ?? '—')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
