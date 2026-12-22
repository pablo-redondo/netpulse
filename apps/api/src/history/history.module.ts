import { Module } from '@nestjs/common';
import { ConsensusModule } from '../consensus/consensus.module';
import { ServicesModule } from '../services/services.module';
import { HistoryController } from './history.controller';
import { HistoryService } from './history.service';

@Module({
  imports: [ServicesModule, ConsensusModule],
  controllers: [HistoryController],
  providers: [HistoryService],
  exports: [HistoryService],
})
export class HistoryModule {}
