import { Module } from '@nestjs/common';
import { FunsquareModule } from '../connectors/funsquare/funsquare.module';
import { GbpModule } from '../connectors/gbp/gbp.module';
import { GreythrModule } from '../connectors/greythr/greythr.module';
import { PetpoojaModule } from '../connectors/petpooja/petpooja.module';
import { RetailModule } from '../connectors/retail/retail.module';
import { SemnoxModule } from '../connectors/semnox/semnox.module';
import { TallyModule } from '../connectors/tally/tally.module';
import { ZohoModule } from '../connectors/zoho/zoho.module';
import { InsightsModule } from '../insights/insights.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({
  imports: [FunsquareModule, PetpoojaModule, ZohoModule, GreythrModule, SemnoxModule, RetailModule, TallyModule, GbpModule, InsightsModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
