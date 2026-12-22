import type { CheckResult, MonitoredService } from '@netpulse/shared-types';
import { formatDate } from '@/lib/format';

interface Step {
  from: 'us' | 'them';
  text: string;
}

interface Exchange {
  title: string;
  explain: string;
  peer: string;
  steps: Step[];
}

/** Lo que hace de verdad cada estrategia de check del backend. */
function exchangeFor(service: MonitoredService, latest: CheckResult | null): Exchange {
  const { target } = service;
  switch (service.type) {
    case 'DNS': {
      const [name, resolver] = target.split('@');
      return {
        title: 'Una pregunta y una respuesta',
        explain:
          'NetPulse pregunta directamente a este servidor DNS, sin pasar por el del sistema. Es correcto si devuelve al menos una dirección.',
        peer: resolver,
        steps: [
          { from: 'us', text: `¿Registro A de ${name}?` },
          { from: 'them', text: 'Lista de direcciones IPv4' },
        ],
      };
    }
    case 'TCP':
      return {
        title: 'Solo el saludo',
        explain:
          'Abre la conexión, mide cuánto tarda y la cierra sin enviar nada. Responde a la misma pregunta que un ping, pero sin necesitar privilegios de administrador.',
        peer: target,
        steps: [
          { from: 'us', text: 'SYN' },
          { from: 'them', text: 'SYN-ACK' },
          { from: 'us', text: 'ACK y cierre' },
        ],
      };
    case 'TLS':
      return {
        title: 'Negociar y leer el certificado',
        explain:
          'Completa la negociación TLS y lee la fecha de caducidad del certificado. Falla si le quedan 14 días o menos, para avisar antes de que caduque.',
        peer: target.includes(':') ? target : `${target}:443`,
        steps: [
          { from: 'us', text: 'ClientHello' },
          { from: 'them', text: 'ServerHello y certificado' },
          { from: 'us', text: 'Finished' },
        ],
      };
    case 'NTP':
      return {
        title: 'Cuatro marcas de tiempo',
        explain:
          'Un cliente NTP propio, escrito sobre UDP. Con la hora de salida y llegada en ambos extremos se calcula el desfase: ((T2 − T1) + (T3 − T4)) / 2.',
        peer: `${target}:123`,
        steps: [
          { from: 'us', text: 'Petición de 48 bytes, sale en T1' },
          { from: 'them', text: 'Llegó en T2, sale en T3, llega en T4' },
        ],
      };
    default:
      return {
        title: 'Como un navegador',
        explain: service.expectedContent
          ? `Pide la página y comprueba dos cosas: que el código sea menor que 400 y que el texto «${service.expectedContent}» aparezca en ella.`
          : 'Pide la página siguiendo redirecciones. Es correcto si el código de respuesta es menor que 400, o si el servicio pide ir más despacio.',
        peer: target.replace(/^https?:\/\//, ''),
        steps: [
          { from: 'us', text: 'GET /' },
          { from: 'them', text: latest?.statusCode ? `Código ${latest.statusCode}` : 'Código de estado y página' },
        ],
      };
  }
}

export function ProtocolExchange({
  service,
  latest,
}: {
  service: MonitoredService;
  latest: CheckResult | null;
}) {
  const exchange = exchangeFor(service, latest);
  // Si la última comprobación falló, el intercambio no llegó al final: se
  // dibuja la petición y el error real, no los pasos que no ocurrieron.
  const failure = latest && !latest.success ? (latest.errorMessage ?? 'Sin respuesta válida') : null;
  const steps = failure ? exchange.steps.slice(0, 1) : exchange.steps;
  return (
    <div className="exchange">
      <div className="exchange-text">
        <h2>{exchange.title}</h2>
        <p>{exchange.explain}</p>
        {(latest?.details || latest?.certExpiresAt) && (
          <dl className="facts">
            {latest.details && (
              <div>
                <dt>Última respuesta</dt>
                <dd>{latest.details}</dd>
              </div>
            )}
            {latest.certExpiresAt && (
              <div>
                <dt>El certificado caduca</dt>
                <dd>{formatDate(latest.certExpiresAt)}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
      <div className="exchange-diagram">
        <div className="exchange-ends">
          <span>NetPulse</span>
          <span>{exchange.peer}</span>
        </div>
        <ol>
          {steps.map((step) => (
            <li key={step.text} className={step.from === 'us' ? 'is-out' : 'is-in'}>
              <span className="sr-only">
                {step.from === 'us' ? 'NetPulse envía: ' : 'El servidor responde: '}
              </span>
              {step.text}
            </li>
          ))}
          {failure && <li className="is-in is-failed">{failure}</li>}
        </ol>
      </div>
    </div>
  );
}
