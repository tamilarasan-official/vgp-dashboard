import { Module } from '@nestjs/common';
import { TallyModule } from '../connectors/tally/tally.module';
import { InsightsModule } from '../insights/insights.module';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

@Module({
  imports: [TallyModule, InsightsModule],
  controllers: [UploadsController],
  providers: [UploadsService],
  exports: [UploadsService],
})
export class UploadsModule {}
