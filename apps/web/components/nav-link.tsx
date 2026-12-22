'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  // El detalle de un servicio cuelga del panel.
  const active =
    href === '/' ? pathname === '/' || pathname.startsWith('/services') : pathname.startsWith(href);

  return (
    <Link href={href} aria-current={active ? 'page' : undefined}>
      {label}
    </Link>
  );
}
