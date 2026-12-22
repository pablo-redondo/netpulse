'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { IdleSwitch } from '@/components/port';

const RETRY_MS = 10_000;
const MAX_RETRIES = 6;

/**
 * El plan gratuito duerme el backend sin tráfico y tarda cerca de un minuto en
 * volver. La petición que ha fallado ya lo está despertando, así que basta con
 * volver a pedir la página: lo hacemos solos, con un tope para no insistir
 * eternamente si la caída es real.
 */
export function ApiUnavailable() {
  const router = useRouter();
  const [attempts, setAttempts] = useState(0);
  const [pending, startTransition] = useTransition();
  const exhausted = attempts >= MAX_RETRIES;

  useEffect(() => {
    if (exhausted || pending) return;
    const timer = setTimeout(() => {
      startTransition(() => router.refresh());
      setAttempts((n) => n + 1);
    }, RETRY_MS);
    return () => clearTimeout(timer);
  }, [attempts, exhausted, pending, router]);

  return (
    <section className="hero is-waiting">
      <div className="wrap">
        <div className="hero-head">
          <h1>{exhausted ? 'El servidor no responde' : 'Despertando al servidor'}</h1>
          <div className="hero-side">
            <p role="status">
              {exhausted
                ? 'Lleva más de un minuto sin contestar, así que esta vez no es solo que estuviera dormido.'
                : 'El backend duerme cuando nadie lo visita y tarda alrededor de un minuto en volver. La página se actualizará sola.'}
            </p>
            {exhausted && (
              <button type="button" className="button" onClick={() => setAttempts(0)}>
                Volver a intentarlo
              </button>
            )}
          </div>
        </div>
        <IdleSwitch off={exhausted} />
      </div>
    </section>
  );
}
