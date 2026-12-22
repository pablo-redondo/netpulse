import { Controller, Get, Param, Query } from '@nestjs/common';
import { ServicesService } from '../services/services.service';
import { IncidentReportService } from './incident-report.service';
import { IncidentsService } from './incidents.service';
import { parseLimit } from './parse-limit';

@Controller()
export class IncidentsController {
  constructor(
    private readonly incidentsService: IncidentsService,
    private readonly servicesService: ServicesService,
    private readonly reports: IncidentReportService,
  ) {}

  @Get('services/:id/incidents')
  async listForService(
    @Param('id') id: string,
    @Query('limit') limitParam?: string,
  ) {
    await this.servicesService.findOne(id);
    return this.incidentsService.listForService(id, parseLimit(limitParam));
  }

  @Get('incidents/recent')
  listRecent(@Query('limit') limitParam?: string) {
    return this.incidentsService.listRecent(parseLimit(limitParam));
  }

  @Get('incidents/:id')
  report(@Param('id') id: string) {
    return this.reports.build(id);
  }
}
