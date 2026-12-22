import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { CheckRunner } from '@netpulse/checks';
import { CENTRAL_PROBE_ID, checkIntervalMs } from '../consensus/intervals';
import { ProbesService } from '../probes/probes.service';
import { RoundsService } from '../probes/rounds.service';
import { RetentionService } from '../retention/retention.service';
import { ServicesService } from '../services/services.service';

const CHECK_INTERVAL_NAME = 'monitored-services-check';

@Injectable()
export class ScheduleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduleService.name);

  private currentRound: Promise<void> = Promise.resolve();

  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly servicesService: ServicesService,
    private readonly checkRunner: CheckRunner,
    private readonly roundsService: RoundsService,
    private readonly probesService: ProbesService,
    private readonly retention: RetentionService,
  ) {}

  onModuleInit() {
    const intervalMs = checkIntervalMs();
    const interval = setInterval(() => this.startRound(), intervalMs);
    this.schedulerRegistry.addInterval(CHECK_INTERVAL_NAME, interval);
    this.logger.log(`Scheduler started, checking every ${intervalMs}ms`);

    this.startRound();
  }

  // Al apagar se espera a la ronda en curso: si no, seguiria escribiendo con la
  // base de datos ya desconectada.
  async onModuleDestroy() {
    if (this.schedulerRegistry.doesExist('interval', CHECK_INTERVAL_NAME)) {
      this.schedulerRegistry.deleteInterval(CHECK_INTERVAL_NAME);
    }
    await this.currentRound;
  }

  private startRound() {
    this.currentRound = this.runChecks();
  }

  // Una ronda nunca puede tumbar el proceso: nadie espera su promesa, asi que una
  // promesa rechazada (la base de datos no responde) mataria a Node y en Render
  // eso es un bucle de reinicio que se lleva por delante tambien la lectura.
  // Se registra el error y el intervalo sigue vivo para reintentarlo.
  private async runChecks(): Promise<void> {
    try {
      const services = await this.servicesService.findAllActive();
      const measuredAt = new Date();
      // CheckRunner no rechaza nunca: un servicio que revienta es un resultado
      // fallido mas y no impide comprobar el resto.
      const checks = await Promise.all(
        services.map(async (service) => ({
          serviceId: service.id,
          ...(await this.checkRunner.execute(service)),
        })),
      );

      // El servidor entrega su ronda por el mismo camino que los agentes.
      await this.roundsService.record(CENTRAL_PROBE_ID, [
        { id: randomUUID(), measuredAt, checks },
      ]);
      await this.probesService.reportSilentProbes();
      this.logger.log(`Ran ${checks.length} checks`);
      await this.retention.purgeIfDue();
    } catch (error) {
      this.logger.error(
        `La ronda de comprobaciones falló entera (¿base de datos inaccesible?): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
