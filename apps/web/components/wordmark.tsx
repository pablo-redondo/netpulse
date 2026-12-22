import Link from 'next/link';

export function Wordmark() {
  return (
    <Link href="/" className="wordmark" aria-label="NetPulse, inicio">
      <svg viewBox="0 0 32 28" aria-hidden>
        <path d="M2 2h28v18h-7v6H9v-6H2Z" />
        <path d="M7 12h5l2.5-5 3.5 9 2.5-4H25" className="wordmark-pulse" />
      </svg>
      NetPulse
    </Link>
  );
}
