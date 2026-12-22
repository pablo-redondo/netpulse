import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';

// Comparacion en tiempo constante: un `===` sale antes en el primer caracter
// distinto, y esa diferencia de tiempo es medible. La longitud si se filtra
// (no hay forma barata de evitarlo), pero el contenido no.
function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// Extrae el secreto de "Authorization: Bearer <token>". Fuera de la URL a
// proposito: una query string acaba en los logs del servidor, en el Referer
// y en el historial del navegador.
export function bearerToken(authorization: string | undefined): string | null {
  if (!authorization) return null;
  const match = /^Bearer[ \t]+(.+)$/i.exec(authorization.trim());
  return match ? match[1].trim() : null;
}

export function assertAdmin(authorization: string | undefined): void {
  const expected = process.env.SEED_SECRET;
  if (!expected) {
    throw new ServiceUnavailableException('SEED_SECRET no configurado');
  }
  const provided = bearerToken(authorization);
  if (provided === null || !secretMatches(provided, expected)) {
    throw new UnauthorizedException();
  }
}
