import { BadRequestException } from '@nestjs/common';
import { parseRounds } from './parse-rounds';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const CHECK = {
  serviceId: 'svc1',
  success: true,
  latencyMs: 12.6,
  statusCode: null,
  errorMessage: null,
  certExpiresAt: '2027-01-01T00:00:00Z',
  details: null,
};

function body(check: object = {}, round: object = {}) {
  return {
    rounds: [
      {
        id: 'ronda-1',
        measuredAt: '2026-12-22T11:59:00Z',
        checks: [{ ...CHECK, ...check }],
        ...round,
      },
    ],
  };
}

describe('parseRounds', () => {
  it('convierte una ronda valida', () => {
    const { rounds, ignored } = parseRounds(body(), NOW);
    expect(ignored).toBe(0);
    expect(rounds[0].measuredAt).toEqual(new Date('2026-12-22T11:59:00Z'));
    expect(rounds[0].checks[0]).toEqual({
      ...CHECK,
      latencyMs: 13,
      certExpiresAt: new Date('2027-01-01T00:00:00Z'),
    });
  });

  it('descarta los campos que no conoce', () => {
    const { rounds } = parseRounds(
      body({ target: 'http://192.168.1.1', probeId: 'otra' }),
      NOW,
    );
    expect(Object.keys(rounds[0].checks[0]).sort()).toEqual(
      Object.keys(CHECK).sort(),
    );
  });

  it('recorta los textos largos y quita los bytes nulos', () => {
    const { rounds } = parseRounds(
      body({ errorMessage: '\0' + 'x'.repeat(5000) }),
      NOW,
    );
    expect(rounds[0].checks[0].errorMessage).toBe('x'.repeat(300));
  });

  it.each([
    ['sin cuerpo', undefined],
    ['rounds no es una lista', { rounds: 'x' }],
    ['demasiadas rondas', { rounds: Array(13).fill({}) }],
    ['demasiados checks', body({}, { checks: Array(201).fill(CHECK) })],
    ['identificador raro', body({ serviceId: "'; DROP TABLE" })],
    ['fecha invalida', body({}, { measuredAt: 'ayer' })],
    ['success no booleano', body({ success: 'si' })],
    ['latencia negativa', body({ latencyMs: -1 })],
    ['latencia no numerica', body({ latencyMs: '12' })],
  ])('rechaza: %s', (_name, input) => {
    expect(() => parseRounds(input, NOW)).toThrow(BadRequestException);
  });

  it.each([
    ['del futuro', '2026-12-22T12:06:00Z'],
    ['de hace mas de una semana', '2026-12-15T11:00:00Z'],
  ])('aparta sin error una ronda %s', (_name, measuredAt) => {
    expect(parseRounds(body({}, { measuredAt }), NOW)).toEqual({
      rounds: [],
      ignored: 1,
    });
  });
});
