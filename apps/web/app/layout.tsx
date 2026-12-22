import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Saira } from 'next/font/google';
import './globals.css';
import { NavLink } from '@/components/nav-link';
import { SiteFooter } from '@/components/site-footer';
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
const SITE_URL = 'https://netpulse.pablo-redondo-costas.workers.dev';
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

const THEME_INIT = `try{var t=localStorage.getItem('netpulse-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}`;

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
            <ThemeToggle />
          </div>
        </header>

        <main id="contenido">{children}</main>

        <SiteFooter />
      </body>
    </html>
  );
}
