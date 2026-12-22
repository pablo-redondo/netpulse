'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  // El detalle de un servicio cuelga del panel, y el de una caída, del estado.
  const active =
    href === '/'
      ? pathname === '/' || pathname.startsWith('/services')
      : pathname.startsWith(href) || (href === '/status' && pathname.startsWith('/incidents'));

  return (
    <Link href={href} aria-current={active ? 'page' : undefined}>
      {label}
    </Link>
  );
}
