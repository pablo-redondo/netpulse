import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { assertAdmin } from '../admin/admin-auth';
import { parseHours } from '../history/parse-hours';
import { ServicesService } from '../services/services.service';
import { ProbesService } from './probes.service';

function cleanText(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim().length > 60) {
    throw new BadRequestException(`${field} debe ser texto de 60 caracteres`);
  }
  return value.trim() || null;
}

@Controller()
export class ProbesController {
  constructor(
    private readonly probesService: ProbesService,
    private readonly servicesService: ServicesService,
  ) {}

  @Get('probes')
  list() {
    return this.probesService.list();
  }

  @Get('services/:id/probes')
  async forService(@Param('id') id: string, @Query('hours') hours?: string) {
    await this.servicesService.findOne(id);
    return this.probesService.forService(id, parseHours(hours));
  }

  @Post('admin/probes')
  register(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: { name?: unknown; location?: unknown } | undefined,
  ) {
    assertAdmin(authorization);
    const name = cleanText(body?.name, 'name');
    if (!name) throw new BadRequestException('Falta name');
    return this.probesService.register(
      name,
      cleanText(body?.location, 'location'),
    );
  }

  @Delete('admin/probes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(
    @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string,
  ): Promise<void> {
    assertAdmin(authorization);
    await this.probesService.revoke(id);
  }
}
