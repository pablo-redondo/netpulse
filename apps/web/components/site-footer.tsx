import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/wordmark';

export const REPO_URL = 'https://github.com/pablo-redondo/netpulse';

/** Un latiguillo que baja desde el borde y se enchufa en el bloque. */
function Drop({ cable, children }: { cable: 'a' | 'b' | 'c'; children: ReactNode }) {
  return (
    <div className="drop" style={{ '--cable': `var(--cable-${cable})` } as React.CSSProperties}>
      <span className="drop-cable" aria-hidden />
      <svg viewBox="0 0 48 36" className="drop-jack" aria-hidden>
        <path d="M3 35h42V9H34V2H14v7H3Z" className="drop-hole" />
        <path d="M7 30h34V12H7Z" className="drop-plug" />
        <path d="M10 33v-6m4 6v-6m4 6v-6m4 6v-6m4 6v-6m4 6v-6m4 6v-6m4 6v-6" className="drop-pins" />
        <path d="M15 24h18V0H15Z" className="drop-boot" />
        <path d="M18 18h12m-12-4h12m-12-4h12" className="drop-grip" />
      </svg>
      {children}
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <Drop cable="c">
          <Wordmark />
          <p>
            Vigila 21 servicios públicos de internet y cuenta cuándo se caen, cuándo van lentos y
            desde dónde se nota.
          </p>
        </Drop>
        <Drop cable="b">
          <h2>La web</h2>
          <ul>
            <li>
              <Link href="/">Panel</Link>
            </li>
            <li>
              <Link href="/topology">Topología</Link>
            </li>
            <li>
              <Link href="/probes">Sondas</Link>
            </li>
            <li>
              <Link href="/status">Estado</Link>
            </li>
          </ul>
        </Drop>
        <Drop cable="a">
          <h2>El proyecto</h2>
          <ul>
            <li>
              <a href={REPO_URL}>Código en GitHub</a>
            </li>
            <li>
              <a href={`${REPO_URL}#readme`}>Cómo funciona</a>
            </li>
            <li>
              <a href={`${REPO_URL}/blob/main/DESIGN.md`}>Por qué está hecho así</a>
            </li>
          </ul>
        </Drop>
        <div className="footer-end">
          <p>Hecho por Pablo Redondo con NestJS, PostgreSQL y Next.js.</p>
          <p>
            Los servicios son ajenos a este proyecto. Se sondean cada cinco minutos, sin escaneos ni
            carga.
          </p>
        </div>
      </div>
    </footer>
  );
}
