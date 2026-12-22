import { ImageResponse } from 'next/og';

export const size = { width: 64, height: 64 };
export const contentType = 'image/png';

/** Un puerto RJ45 con un pulso dentro, igual que el logotipo. */
export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0f3b45', borderRadius: 12 }}>
        <svg width="64" height="64" viewBox="0 0 64 64" fill="none" strokeWidth="5" strokeLinejoin="round">
          <path d="M8 12h48v32H44v10H20V44H8Z" stroke="#fff" />
          <path d="M16 29h9l5-9 6 17 4-8h8" stroke="#45d694" />
        </svg>
      </div>
    ),
    size,
  );
}
