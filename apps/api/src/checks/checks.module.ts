import { Module } from '@nestjs/common';
import { CheckRunner, createCheckRunner } from '@netpulse/checks';

// Las comprobaciones viven en packages/checks porque las comparten el servidor
// y el agente: si cada uno tuviera las suyas, sus votos no serian comparables.
@Module({
  providers: [{ provide: CheckRunner, useFactory: createCheckRunner }],
  exports: [CheckRunner],
})
export class ChecksModule {}
