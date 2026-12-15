import { AssistantModule } from './assistant/assistant.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { HealthController } from './health/health.controller';
import { FunsquareModule } from './connectors/funsquare/funsquare.module';
import { TallyModule } from './connectors/tally/tally.module';
import { ZohoModule } from './connectors/zoho/zoho.module';
import { GreythrModule } from './connectors/greythr/greythr.module';
import { AuthModule } from './auth/auth.module';
import { UploadsModule } from './uploads/uploads.module';
import { PetpoojaModule } from './connectors/petpooja/petpooja.module';
import { AdminModule } from './admin/admin.module';
import { SemnoxModule } from './connectors/semnox/semnox.module';
import { RetailModule } from './connectors/retail/retail.module';
import { GbpModule } from './connectors/gbp/gbp.module';
import { CoreModule } from './core/core.module';
import { InsightsModule } from './insights/insights.module';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), ScheduleModule.forRoot(), PrismaModule, CoreModule, InsightsModule, FunsquareModule, TallyModule, ZohoModule, GreythrModule, AuthModule, UploadsModule, PetpoojaModule, AdminModule, AssistantModule, SemnoxModule, RetailModule, GbpModule],
  controllers: [HealthController],
})
export class AppModule {}
