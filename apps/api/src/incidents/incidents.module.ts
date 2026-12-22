import { Module } from '@nestjs/common';
import { ConsensusModule } from '../consensus/consensus.module';
import { ServicesModule } from '../services/services.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { IncidentReportService } from './incident-report.service';
import { IncidentsController } from './incidents.controller';
import { IncidentsService } from './incidents.service';

@Module({
  imports: [ServicesModule, NotificationsModule, ConsensusModule],
  controllers: [IncidentsController],
  providers: [IncidentsService, IncidentReportService],
  exports: [IncidentsService],
})
export class IncidentsModule {}
