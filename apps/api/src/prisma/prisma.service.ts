import {
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '#prisma/client';

// Los 5 s de Prisma se quedan cortos con Neon recien despertado.
export const TRANSACTION = { maxWait: 15_000, timeout: 30_000 };

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown
{
  constructor() {
    super({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  // Lo ultimo de todo, cuando el resto de modulos ya ha terminado.
  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
