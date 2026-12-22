import { Module } from '@nestjs/common';
import { ScheduleModule as NestScheduleModule } from '@nestjs/schedule';
import { ChecksModule } from '../checks/checks.module';
import { ProbesModule } from '../probes/probes.module';
import { RetentionModule } from '../retention/retention.module';
import { ServicesModule } from '../services/services.module';
import { ScheduleService } from './schedule.service';

@Module({
  imports: [
    NestScheduleModule.forRoot(),
    ChecksModule,
    ProbesModule,
    RetentionModule,
    ServicesModule,
  ],
  providers: [ScheduleService],
})
export class ScheduleModule {}
