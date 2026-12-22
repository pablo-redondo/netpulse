import { Controller, Get, Param, Query } from '@nestjs/common';
import { parseLimit } from '../incidents/parse-limit';
import { ServicesService } from '../services/services.service';
import { SlowdownsService } from './slowdowns.service';

@Controller()
export class SlowdownsController {
  constructor(
    private readonly slowdowns: SlowdownsService,
    private readonly services: ServicesService,
  ) {}

  @Get('services/:id/slowdowns')
  async forService(@Param('id') id: string, @Query('limit') limit?: string) {
    await this.services.findOne(id);
    return this.slowdowns.list(parseLimit(limit), id);
  }

  @Get('slowdowns/recent')
  recent(@Query('limit') limit?: string) {
    return this.slowdowns.list(parseLimit(limit));
  }
}
