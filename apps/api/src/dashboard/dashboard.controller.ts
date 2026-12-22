import { Controller, Get, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { parseHours } from '../history/parse-hours';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  getOverview(@Query('hours') hoursParam?: string) {
    return this.dashboardService.getOverview(parseHours(hoursParam));
  }
}
