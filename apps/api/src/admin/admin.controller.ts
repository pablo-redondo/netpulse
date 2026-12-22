import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { assertAdmin } from './admin-auth';
import { seedServices } from './seed-data';

// Sembrado del catalogo de servicios en produccion: dispara la conexion a la
// base de datos desde dentro de Render, evitando depender de una conexion
// externa a Postgres (el plan free no da Shell ni Jobs). Protegido por
// SEED_SECRET. Es idempotente (upsert), asi que volver a llamarlo tras añadir
// servicios nuevos al catalogo es seguro.
//
// Es la unica escritura sobre MonitoredService de toda la API, y no acepta
// datos del cliente: el payload es el catalogo fijo de seed-data.ts, de modo
// que ni siquiera con el secreto se puede dar de alta un target arbitrario.
@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('seed')
  // POST devuelve 201 por defecto en Nest; lo fijamos a 200 para no cambiar
  // el codigo de exito al endurecer el endpoint.
  @HttpCode(HttpStatus.OK)
  async seed(@Headers('authorization') authorization?: string) {
    assertAdmin(authorization);

    for (const service of seedServices) {
      const expectedContent = service.expectedContent ?? null;
      await this.prisma.monitoredService.upsert({
        where: { name: service.name },
        update: {
          type: service.type,
          target: service.target,
          vlanGroup: service.vlanGroup,
          expectedContent,
          isActive: true,
        },
        create: { ...service, expectedContent },
      });
    }

    return { seeded: seedServices.length };
  }
}
