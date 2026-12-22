import { judge, type Pace, slowdownTransition, toBaseline } from './pace';

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

/** Lo mismo que hace la consulta SQL, para poder simular sin base de datos. */
function learn(hourly: number[]) {
  const logs = hourly.map(Math.log);
  const center = median(logs);
  const mad = median(logs.map((value) => Math.abs(value - center)));
  return toBaseline(center, mad, hourly.length);
}

function baseline(typical: number, mad = 0) {
  const result = toBaseline(Math.log(typical), mad, 100);
  if (!result) throw new Error('sin baseline');
  return result;
}

describe('toBaseline', () => {
  it('sin historico suficiente no opina', () => {
    expect(toBaseline(Math.log(50), 0.1, 11)).toBeNull();
    expect(toBaseline(Math.log(50), 0.1, 12)).not.toBeNull();
  });

  it('a un servicio muy estable le exige un cambio que se note', () => {
    expect(baseline(12).limitMs).toBeCloseTo(62);
    expect(baseline(200).limitMs).toBeCloseTo(400);
  });

  it('a un servicio irregular le da mas margen', () => {
    expect(baseline(200, 0.3).limitMs).toBeGreaterThan(1000);
  });

  it('unos picos en el historico no lo descolocan', () => {
    const hourly = Array.from({ length: 95 }, (_, i) => 100 + (i % 10));
    const clean = learn(hourly);
    const dirty = learn([...hourly, 5000, 8000, 9000, 9500, 9900]);
    expect(dirty?.typicalMs).toBeCloseTo(clean?.typicalMs ?? 0, -1);
    expect(dirty?.limitMs).toBeLessThan((clean?.limitMs ?? 0) * 1.1);
  });
});

describe('judge', () => {
  const normal = baseline(100); // limite 200, vuelta a la normalidad 141

  it.each<[number[], Pace]>([
    [[210, 250, 300], 'slow'],
    [[900, 100, 110], 'normal'], // un pico
    [[900, 900, 110], 'unsure'],
    [[210, 190, 220], 'unsure'], // en la frontera
    [[150, 160, 170], 'unsure'], // mejor, pero aun no
    [[120, 130, 900], 'normal'],
  ])('%j es %s', (latencies, expected) => {
    expect(judge(latencies, normal)).toBe(expected);
  });
});

describe('slowdownTransition', () => {
  it.each<[Pace[], boolean, 'open' | 'close' | null]>([
    [['slow'], false, 'open'],
    [['slow', 'normal'], false, null],
    [['slow', 'slow', 'normal'], false, 'open'],
    [['slow', 'unsure', 'unsure'], false, null],
    [['normal'], true, 'close'],
    [['normal', 'slow'], true, null],
    [['unsure'], true, null],
    [[], false, null],
    [[], true, null], // sin datos no se da por terminada
  ])('%j con abierta=%s: %s', (paces, isOpen, expected) => {
    expect(slowdownTransition(paces, isOpen)).toBe(expected);
  });
});

// Un detector que avisa por nada se acaba ignorando, asi que se mide sobre
// meses simulados: ruido con cola larga, ritmo dia/noche y picos sueltos.
describe('simulacion', () => {
  const PER_HOUR = 12;
  const DAY = 24 * PER_HOUR;

  // Generador con semilla: el resultado es siempre el mismo.
  function random(seed: number) {
    let state = seed;
    const uniform = () => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
      return (state + 0.5) / 2 ** 32;
    };
    return {
      uniform,
      normal: () =>
        Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform()),
    };
  }

  function simulate(
    seed: number,
    days: number,
    factor: (check: number) => number = () => 1,
  ) {
    const { uniform, normal } = random(seed);
    const typical = 15 * 10 ** (uniform() * 1.3);
    const noise = 0.05 + uniform() * 0.25;
    return Array.from({ length: days * DAY }, (_, i) => {
      const daily = 1 + 0.2 * Math.sin((2 * Math.PI * i) / DAY);
      const spike = uniform() < 0.01 ? 2 + uniform() * 8 : 1;
      return typical * daily * Math.exp(noise * normal()) * spike * factor(i);
    });
  }

  /** Recorre la serie como lo haria el servidor y devuelve cuando abre. */
  function openings(series: number[]): number[] {
    const hourly: number[] = [];
    const opened: number[] = [];
    let isOpen = false;
    let known: ReturnType<typeof learn> = null;
    for (let i = 0; i < series.length; i++) {
      if (i > 0 && i % PER_HOUR === 0) {
        const hour = series.slice(i - PER_HOUR, i);
        hourly.push(hour.reduce((sum, value) => sum + value, 0) / PER_HOUR);
        known = learn(hourly.slice(-14 * 24 - 1, -1));
      }
      if (!known || i < 2) continue;
      const pace = judge(series.slice(i - 2, i + 1), known);
      const transition = slowdownTransition([pace], isOpen);
      if (transition === 'open') opened.push(i);
      if (transition) isOpen = transition === 'open';
    }
    return opened;
  }

  it('21 servicios durante 30 dias normales: ninguna falsa alarma', () => {
    const alarms = Array.from({ length: 21 }, (_, seed) =>
      openings(simulate(seed + 1, 30)),
    );
    expect(alarms.flat()).toHaveLength(0);
  });

  it('un servicio que pasa a tardar ocho veces mas se detecta en media hora', () => {
    const start = 10 * DAY;
    for (let seed = 1; seed <= 21; seed++) {
      const slow = (i: number) => (i >= start && i < start + 36 ? 8 : 1);
      const opened = openings(simulate(seed, 12, slow));
      expect(opened).toHaveLength(1);
      expect(opened[0]).toBeGreaterThanOrEqual(start + 2);
      expect(opened[0]).toBeLessThanOrEqual(start + 6);
    }
  });
});
