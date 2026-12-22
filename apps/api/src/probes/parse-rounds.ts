import { BadRequestException } from '@nestjs/common';
import type { AgentCheck } from '@netpulse/shared-types';
import type { Round } from './rounds.service';

const MAX_ROUNDS = 12;
const MAX_CHECKS = 200;
const MAX_TEXT = 300;
const MAX_LATENCY_MS = 600_000;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

function fail(message: string): never {
  throw new BadRequestException(message);
}

function asObject(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${name} debe ser un objeto`);
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown, max: number, name: string): unknown[] {
  if (!Array.isArray(value) || value.length > max) {
    fail(`${name} debe ser una lista de ${max} elementos como maximo`);
  }
  return value;
}

function asId(value: unknown, name: string): string {
  if (typeof value !== 'string' || !/^[\w-]{1,64}$/.test(value)) {
    fail(`${name} no es un identificador valido`);
  }
  return value;
}

function asDate(value: unknown, name: string): Date {
  const date = new Date(typeof value === 'string' ? value : NaN);
  if (Number.isNaN(date.getTime())) fail(`${name} no es una fecha valida`);
  return date;
}

function asInteger(value: unknown, max: number, name: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !(value >= 0 && value <= max)) {
    fail(`${name} esta fuera de rango`);
  }
  return Math.round(value);
}

function asText(value: unknown, name: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') fail(`${name} debe ser texto`);
  // Postgres rechaza el byte nulo en columnas de texto.
  return value.replaceAll('\0', '').slice(0, MAX_TEXT);
}

function parseCheck(value: unknown): Round['checks'][number] {
  const check: Partial<Record<keyof AgentCheck, unknown>> = asObject(
    value,
    'check',
  );
  if (typeof check.success !== 'boolean') fail('success debe ser booleano');
  return {
    serviceId: asId(check.serviceId, 'serviceId'),
    success: check.success,
    latencyMs: asInteger(check.latencyMs, MAX_LATENCY_MS, 'latencyMs'),
    statusCode: asInteger(check.statusCode, 999, 'statusCode'),
    errorMessage: asText(check.errorMessage, 'errorMessage'),
    certExpiresAt:
      check.certExpiresAt == null
        ? null
        : asDate(check.certExpiresAt, 'certExpiresAt'),
    details: asText(check.details, 'details'),
  };
}

/**
 * Valida el cuerpo que manda un agente. Un token puede acabar en malas manos,
 * asi que se trata como entrada hostil: todo acotado y nada sin comprobar.
 *
 * Una ronda con formato incorrecto es un error (400). Una correcta pero fuera
 * de la ventana de tiempo solo se aparta: si tumbase la peticion, el agente la
 * reintentaria sin fin y bloquearia las que vienen detras.
 */
export function parseRounds(
  body: unknown,
  now = Date.now(),
): { rounds: Round[]; ignored: number } {
  const parsed = asArray(
    asObject(body, 'El cuerpo').rounds,
    MAX_ROUNDS,
    'rounds',
  ).map((value): Round => {
    const round = asObject(value, 'round');
    return {
      id: asId(round.id, 'id'),
      measuredAt: asDate(round.measuredAt, 'measuredAt'),
      checks: asArray(round.checks, MAX_CHECKS, 'checks').map(parseCheck),
    };
  });

  const rounds = parsed.filter(({ measuredAt }) => {
    const age = now - measuredAt.getTime();
    return age <= MAX_AGE_MS && age >= -MAX_CLOCK_SKEW_MS;
  });
  const count = (list: Round[]) =>
    list.reduce((sum, round) => sum + round.checks.length, 0);
  return { rounds, ignored: count(parsed) - count(rounds) };
}
