import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'NetPulse: líneas de latencia apiladas en crestas sobre fondo azul';

/** Crestas decorativas y deterministas: la imagen se genera en el build, sin datos. */
function ridge(row: number): string {
  const base = 345 + row * 22;
  let path = `M-30,${base}`;
  let previous = base;
  for (let x = 0; x <= 1230; x += 30) {
    const centre = Math.exp(-(((x - 640) / 250) ** 2));
    const noise = Math.abs(Math.sin(x * 0.031 * (row + 2)) * Math.cos(x * 0.017 + row * 1.7));
    const y = base - 4 - centre * noise * 120;
    path += `C${x - 15},${previous.toFixed(1)} ${x - 15},${y.toFixed(1)} ${x},${y.toFixed(1)}`;
    previous = y;
  }
  return path;
}

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#2230f0', color: '#fff', position: 'relative' }}>
        <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: 'absolute', top: 0, left: 0 }}>
          {Array.from({ length: 14 }, (_, row) => (
            <path key={row} d={`${ridge(row)}V660H-30Z`} fill="#2230f0" stroke={row === 8 ? '#ffd43b' : '#fff'} strokeWidth="3" />
          ))}
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', padding: '56px 64px' }}>
          <div style={{ display: 'flex', fontSize: 104, fontWeight: 700, letterSpacing: -4, lineHeight: 1 }}>NetPulse</div>
          <div style={{ display: 'flex', fontSize: 34, marginTop: 14 }}>El pulso de 21 servicios de internet</div>
        </div>
      </div>
    ),
    size,
  );
}
