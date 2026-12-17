import { Module } from '@nestjs/common';
import { GbpModule } from '../connectors/gbp/gbp.module';
import { GreythrModule } from '../connectors/greythr/greythr.module';
import { PetpoojaModule } from '../connectors/petpooja/petpooja.module';
import { ZohoModule } from '../connectors/zoho/zoho.module';
import { RetailModule } from '../connectors/retail/retail.module';
import { SemnoxModule } from '../connectors/semnox/semnox.module';
import { LeaksService } from './leaks.service';
import { TallyModule } from '../connectors/tally/tally.module';
import { ShopsService } from './shops.service';
import { PageAiService } from './page-ai.service';
import { DigestService } from './digest.service';
import { ExportService } from './export.service';
import { FeedbackService } from './feedback.service';
import { AlertsController, InsightsController, NotificationsController } from './insights.controller';
import { InsightsService } from './insights.service';
import { MonitorService } from './monitor.service';
import { PropertyService } from './property.service';
import { RevenueService } from './revenue.service';

@Module({
  imports: [PetpoojaModule, ZohoModule, GreythrModule, GbpModule, RetailModule, SemnoxModule, TallyModule],
  controllers: [InsightsController, NotificationsController, AlertsController],
  providers: [RevenueService, InsightsService, FeedbackService, MonitorService, DigestService, ExportService, PropertyService, LeaksService, ShopsService, PageAiService],
  exports: [FeedbackService, InsightsService, RevenueService],
})
export class InsightsModule {}
