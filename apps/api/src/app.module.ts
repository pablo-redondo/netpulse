import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { ServicesModule } from './services/services.module';
import { HistoryModule } from './history/history.module';
import { ScheduleModule } from './schedule/schedule.module';
import { AdminModule } from './admin/admin.module';
import { IncidentsModule } from './incidents/incidents.module';
import { SlowdownsModule } from './slowdowns/slowdowns.module';
import { ProbesModule } from './probes/probes.module';
import { DashboardModule } from './dashboard/dashboard.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    ServicesModule,
    HistoryModule,
    ScheduleModule,
    AdminModule,
    IncidentsModule,
    DashboardModule,
    ProbesModule,
    SlowdownsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
