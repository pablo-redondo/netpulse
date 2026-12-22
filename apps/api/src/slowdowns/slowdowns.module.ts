import { Module } from '@nestjs/common';
import { ConsensusModule } from '../consensus/consensus.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ServicesModule } from '../services/services.module';
import { BaselineService } from './baseline.service';
import { SlowdownsController } from './slowdowns.controller';
import { SlowdownsService } from './slowdowns.service';

@Module({
  imports: [ConsensusModule, NotificationsModule, ServicesModule],
  controllers: [SlowdownsController],
  providers: [BaselineService, SlowdownsService],
  exports: [BaselineService, SlowdownsService],
})
export class SlowdownsModule {}
