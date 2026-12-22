import { Module } from '@nestjs/common';
import { ConsensusModule } from '../consensus/consensus.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ServicesModule } from '../services/services.module';
import { AgentController } from './agent.controller';
import { ProbesController } from './probes.controller';
import { ProbesService } from './probes.service';
import { RoundsService } from './rounds.service';

@Module({
  imports: [
    ConsensusModule,
    IncidentsModule,
    NotificationsModule,
    ServicesModule,
  ],
  controllers: [AgentController, ProbesController],
  providers: [ProbesService, RoundsService],
  exports: [ProbesService, RoundsService],
})
export class ProbesModule {}
