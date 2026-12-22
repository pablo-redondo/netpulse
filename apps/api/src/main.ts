import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Un lote de rondas de un agente que ha estado sin conexion pasa de los
  // 100 KB que admite Express por defecto.
  app.useBodyParser('json', { limit: '512kb' });
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
