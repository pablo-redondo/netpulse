import { ImageResponse } from 'next/og';

export const size = { width: 64, height: 64 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#2230f0', borderRadius: 12 }}>
        <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round">
          <path d="M8 30h10c6 0 6-16 13-16s7 16 13 16h12" />
          <path d="M8 48h16c6 0 6-18 13-18s7 18 13 18h6" />
        </svg>
      </div>
    ),
    size,
  );
}
