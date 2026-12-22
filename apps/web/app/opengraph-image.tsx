import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'NetPulse: el frontal de un switch con sus puertos y sus luces';

const CABLES = ['#f0b92b', '#3d8fd9', '#e8743b', '#a9b4b6', '#9a6fc4'];

/** Decorativa: se genera en el build, sin datos. Por eso todo está en verde. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#0f3b45', color: '#fff', padding: 64 }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 100, fontWeight: 700, letterSpacing: -3, lineHeight: 1 }}>NetPulse</div>
          <div style={{ display: 'flex', fontSize: 36, marginTop: 18, color: '#b9d0d4' }}>21 servicios de internet, puerto a puerto</div>
        </div>
        <div style={{ display: 'flex', background: '#d6dcda', borderRadius: 12, padding: 28 }}>
          <svg width="1016" height="230" viewBox="0 0 1016 230">
            {Array.from({ length: 20 }, (_, i) => {
              const x = (i % 10) * 102 + 5;
              const y = Math.floor(i / 10) * 120;
              return (
                <g key={i}>
                  <rect x={x + 5} y={y} width="26" height="13" rx="3" fill="#1fb573" />
                  <rect x={x + 58} y={y} width="26" height="13" rx="3" fill="#1fb573" />
                  <path d={`M${x} ${y + 20}h90v56h-24v16h-42v-16h-24Z`} fill="#0b1214" />
                  <rect x={x + 26} y={y + 44} width="38" height="48" fill={CABLES[Math.floor((i % 10) / 2)]} />
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    ),
    size,
  );
}
