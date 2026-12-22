import type { ProbeVote } from '@netpulse/shared-types';
import {
  decide,
  incidentTransition,
  isBlindRound,
  probeState,
} from './consensus';

// 'ukk' -> una sonda que falla (k = caido) y otra que ve el servicio (u = up).
function votes(pattern: string): ProbeVote[] {
  return [...pattern].map((char, index) => ({
    probeId: `p${index}`,
    probeName: `Sonda ${index}`,
    success: char === 'u',
    latencyMs: null,
    errorMessage: null,
    measuredAt: new Date(0).toISOString(),
  }));
}

describe('decide', () => {
  it.each([
    ['', 'unknown'],
    ['u', 'up'],
    ['k', 'down'],
    ['uk', 'split'],
    ['kk', 'down'],
    ['uuk', 'split'],
    ['ukk', 'down'],
    ['uukk', 'split'],
  ])('con los votos "%s" el estado es %s', (pattern, state) => {
    expect(decide(votes(pattern)).state).toBe(state);
  });
});

describe('incidentTransition', () => {
  it.each([
    // votos, ¿habia incidente?, que hacer
    ['k', false, 'open'],
    ['k', true, null],
    ['u', true, 'resolve'],
    ['u', false, null],
    ['ukk', false, 'open'],
    ['uuk', false, null],
    ['uuk', true, 'resolve'],
    // Empate: se queda como estuviera, para no abrir y cerrar sin parar.
    ['uk', false, null],
    ['uk', true, null],
    // Nadie puede votar: no se inventa ni una caida ni una recuperacion.
    ['', false, null],
    ['', true, null],
  ])('votos "%s" con incidente abierto=%s -> %s', (pattern, open, expected) => {
    expect(incidentTransition(decide(votes(pattern)), open)).toBe(expected);
  });
});

describe('isBlindRound', () => {
  const round = (ok: number, failed: number) => [
    ...Array.from({ length: ok }, () => ({ success: true })),
    ...Array.from({ length: failed }, () => ({ success: false })),
  ];

  it('si falla casi todo, la culpa es de la conexion de la sonda', () => {
    expect(isBlindRound(round(0, 21))).toBe(true);
    expect(isBlindRound(round(8, 13))).toBe(true);
  });

  it('una caida grande de un proveedor no se confunde con estar sin red', () => {
    expect(isBlindRound(round(13, 8))).toBe(false);
  });

  it('con pocos servicios no hay muestra para decidirlo', () => {
    expect(isBlindRound(round(0, 4))).toBe(false);
  });
});

describe('probeState', () => {
  const at = (ms: number, blind = false) =>
    probeState({ lastSeenAt: new Date(ms), blind }, 1000, 5000);

  it('distingue los cuatro estados', () => {
    expect(probeState({ lastSeenAt: null, blind: false }, 1000, 5000)).toBe(
      'pending',
    );
    expect(at(4000)).toBe('online');
    expect(at(4000, true)).toBe('blind');
    expect(at(3999)).toBe('offline');
    expect(at(3999, true)).toBe('offline');
  });
});
