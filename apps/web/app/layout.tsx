import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Saira } from 'next/font/google';
import { ViewTransition } from 'react';
import './globals.css';
import { NavLink } from '@/components/nav-link';
import { REPO_URL, SiteFooter } from '@/components/site-footer';
import { ThemeToggle } from '@/components/theme-toggle';
import { Wordmark } from '@/components/wordmark';

// Saira recuerda a la serigrafía de los equipos de red y tiene eje de anchura:
// estrecha para las etiquetas de los puertos, normal para lo demás. La mono es
// para la pantalla del switch y las direcciones.
const saira = Saira({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-saira',
  display: 'swap',
});
const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '600'],
  variable: '--font-plex-mono',
  display: 'swap',
});

// Next la necesita para dar URLs absolutas a las imágenes de compartir.
const SITE_URL = 'https://netpulse.pablo-redondo.dev';
const DESCRIPTION =
  'Monitor de red que sondea 21 servicios públicos por HTTP, DNS, TCP, TLS y NTP y dibuja su latencia y sus caídas.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'NetPulse', template: '%s · NetPulse' },
  description: DESCRIPTION,
  openGraph: {
    title: 'NetPulse',
    description: DESCRIPTION,
    siteName: 'NetPulse',
    type: 'website',
    locale: 'es_ES',
  },
  twitter: { card: 'summary_large_image', title: 'NetPulse', description: DESCRIPTION },
};

export const viewport: Viewport = { themeColor: '#0f3b45' };

const THEME_INIT = `try{var t=localStorage.getItem('netpulse-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;if(localStorage.getItem('netpulse-leds')==='off')document.documentElement.dataset.leds='off'}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<'/'>) {
  // suppressHydrationWarning: el script escribe data-theme antes de hidratar.
  return (
    <html lang="es" className={`${saira.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body>
        <a href="#contenido" className="skip-link">
          Saltar al contenido
        </a>
        <header className="site-header">
          <div className="wrap">
            <Wordmark />
            <nav className="site-nav" aria-label="Principal">
              <NavLink href="/" label="Panel" />
              <NavLink href="/topology" label="Topología" />
              <NavLink href="/probes" label="Sondas" />
              <NavLink href="/status" label="Estado" />
            </nav>
            <div className="header-tools">
              <a href={REPO_URL} aria-label="Código en GitHub" className="icon-button">
                <svg viewBox="0 0 16 16" aria-hidden className="icon-solid">
                  <path d="M8 .2a8 8 0 0 0-2.5 15.6c.4.1.5-.2.5-.4v-1.5c-2.2.5-2.7-.9-2.7-.9-.4-.9-.9-1.2-.9-1.2-.7-.5.1-.5.1-.5.8.1 1.2.8 1.2.8.7 1.2 1.9.9 2.3.7.1-.5.3-.9.5-1.1-1.8-.2-3.6-.9-3.6-4 0-.9.3-1.6.8-2.1-.1-.2-.4-1 .1-2.1 0 0 .7-.2 2.2.8a7.5 7.5 0 0 1 4 0c1.5-1 2.2-.8 2.2-.8.4 1.1.2 1.9.1 2.1.5.6.8 1.3.8 2.1 0 3.1-1.9 3.7-3.7 3.9.3.3.6.8.6 1.5v2.2c0 .2.1.5.6.4A8 8 0 0 0 8 .2Z" />
                </svg>
              </a>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main id="contenido">
          <ViewTransition>
            <div className="page">{children}</div>
          </ViewTransition>
        </main>

        <SiteFooter />
      </body>
    </html>
  );
}
