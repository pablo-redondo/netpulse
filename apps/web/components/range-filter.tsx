import Link from 'next/link';

export const RANGES = [
  { hours: 24, label: '24 horas', phrase: 'las últimas 24 horas' },
  { hours: 168, label: '7 días', phrase: 'los últimos 7 días' },
  { hours: 720, label: '30 días', phrase: 'los últimos 30 días' },
] as const;

export function parseRange(value: string | string[] | undefined): number {
  const parsed = Number(value);
  return RANGES.some((range) => range.hours === parsed) ? parsed : 24;
}

export function rangePhrase(hours: number): string {
  return RANGES.find((range) => range.hours === hours)?.phrase ?? `las últimas ${hours} horas`;
}

/** Ventana de tiempo: gobierna todo lo que hay en la página, no solo la gráfica. */
export function RangeFilter({ basePath, hours }: { basePath: string; hours: number }) {
  return (
    <nav className="segmented" aria-label="Ventana de tiempo">
      {RANGES.map((range) => (
        <Link
          key={range.hours}
          href={`${basePath}?hours=${range.hours}`}
          scroll={false}
          aria-current={range.hours === hours ? 'true' : undefined}
        >
          {range.label}
        </Link>
      ))}
    </nav>
  );
}
