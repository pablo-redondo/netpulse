import Link from 'next/link';
import type { ReactNode } from 'react';

const STEPS: { title: string; text: ReactNode }[] = [
  {
    title: 'Medir',
    text: 'Cada sonda hace la petición de verdad: descarga la página, resuelve el nombre, abre el puerto, lee el certificado o pide la hora.',
  },
  {
    title: 'Votar',
    text: (
      <>
        Que una sonda no llegue no basta. Es una caída si no llega la mayoría de{' '}
        <Link href="/probes">las sondas</Link>.
      </>
    ),
  },
  {
    title: 'Comparar',
    text: 'La latencia se mide contra lo que ese mismo servicio ha tardado las dos últimas semanas, así se ve si va lento sin estar caído.',
  },
  {
    title: 'Contarlo',
    text: (
      <>
        Se abre un incidente, sale el aviso y queda un informe en{' '}
        <Link href="/status">la página de estado</Link>.
      </>
    ),
  },
];

/** El recorrido de una comprobación: un cable que pasa por cuatro tomas. */
export function CheckPath() {
  return (
    <ol className="path">
      {STEPS.map(({ title, text }) => (
        <li key={title}>
          <svg viewBox="0 0 48 34" aria-hidden>
            <path d="M3 1h42v24H34v8H14v-8H3Z" />
            <path d="M10 4v7m4-7v7m4-7v7m4-7v7m4-7v7m4-7v7m4-7v7m4-7v7" />
          </svg>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}
