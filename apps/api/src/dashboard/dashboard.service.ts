import { Injectable } from '@nestjs/common';
import type {
  CheckResult,
  Consensus,
  HourlyStat,
  MonitoredService,
  Slowdown,
  UptimeSummary,
} from '@netpulse/shared-types';
import { decide } from '../consensus/consensus';
import { ConsensusService } from '../consensus/consensus.service';
import { ServicesService } from '../services/services.service';
import { SlowdownsService } from '../slowdowns/slowdowns.service';
import { HistoryService } from '../history/history.service';

export interface ServiceOverview {
  service: MonitoredService;
  latest: CheckResult | null;
  consensus: Consensus;
  uptime: UptimeSummary;
  history: HourlyStat[];
  /** Ralentizacion en curso, si la hay. */
  slowdown: Slowdown | null;
}

// Ensambla en el servidor lo que antes montaba el frontend con 1 + N*3
// peticiones HTTP (una por servicio y comprobación). Aqui cada servicio es
// una consulta directa a la base de datos, no una peticion de red, asi que
// componer 21 servicios cuesta lo mismo que componer 5: nada relevante.
//
// Existe porque ese patron N+1 reventaba el limite de 50 subpeticiones
// externas por invocacion del plan free de Cloudflare Workers en cuanto el
// catalogo paso de ~10 a 21 servicios (1 + 21*3 = 64 > 50): el dashboard
// dejaba de cargar con un ApiUnavailableError generico, con el backend sano
// de verdad. Con este endpoint el frontend hace una unica peticion.
@Injectable()
export class DashboardService {
  constructor(
    private readonly servicesService: ServicesService,
    private readonly historyService: HistoryService,
    private readonly consensusService: ConsensusService,
    private readonly slowdownsService: SlowdownsService,
  ) {}

  async getOverview(hours: number): Promise<ServiceOverview[]> {
    const [services, consensusByService, slowdowns] = await Promise.all([
      this.servicesService.findAll(),
      this.consensusService.getAll(),
      this.slowdownsService.listOpen(),
    ]);

    return Promise.all(
      services.map(async (service) => {
        const consensus = consensusByService.get(service.id) ?? decide([]);
        const [latest, uptime, history] = await Promise.all([
          this.historyService.getLatestResult(service.id, consensus),
          this.historyService.getUptime(service.id, hours),
          this.historyService.getLatencyHistory(service.id, hours),
        ]);
        const slowdown =
          slowdowns.find((item) => item.serviceId === service.id) ?? null;
        return { service, latest, consensus, uptime, history, slowdown };
      }),
    );
  }
}
