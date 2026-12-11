import { Module } from '@nestjs/common';
import { SyncModule } from '../../sync/sync.module';
import { SemnoxController } from './semnox.controller';
import { SemnoxQueryService } from './semnox.query.service';
import { SemnoxSyncService } from './semnox.sync.service';

@Module({
  imports: [SyncModule],
  controllers: [SemnoxController],
  providers: [SemnoxSyncService, SemnoxQueryService],
  exports: [SemnoxQueryService],
})
export class SemnoxModule {}
