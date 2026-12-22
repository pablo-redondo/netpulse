import { Module } from '@nestjs/common';
import { ConsensusModule } from '../consensus/consensus.module';
import { ServicesModule } from '../services/services.module';
import { HistoryModule } from '../history/history.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [ServicesModule, HistoryModule, ConsensusModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
