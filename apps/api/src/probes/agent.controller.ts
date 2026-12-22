import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AgentConfig, AgentReceipt } from '@netpulse/shared-types';
import type { Probe } from '#prisma/client';
import { parseRounds } from './parse-rounds';
import { CurrentProbe, ProbeAuthGuard } from './probe-auth.guard';
import { ProbesService } from './probes.service';
import { RoundsService } from './rounds.service';

/**
 * Lo que usan los agentes. El trabajo lo reparte el servidor: un agente solo
 * puede informar sobre servicios del catalogo, nunca añadir destinos.
 */
@Controller('agent')
@UseGuards(ProbeAuthGuard)
export class AgentController {
  constructor(
    private readonly probesService: ProbesService,
    private readonly roundsService: RoundsService,
  ) {}

  @Get('config')
  getConfig(@CurrentProbe() probe: Probe): Promise<AgentConfig> {
    return this.probesService.configFor(probe);
  }

  @Post('rounds')
  @HttpCode(HttpStatus.OK)
  async postRounds(
    @CurrentProbe() probe: Probe,
    @Body() body: unknown,
  ): Promise<AgentReceipt> {
    const { rounds, ignored } = parseRounds(body);
    const receipt = await this.roundsService.record(probe.id, rounds);
    return { ...receipt, ignored: receipt.ignored + ignored };
  }
}
