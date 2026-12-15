import { Module } from '@nestjs/common';
import { SyncModule } from '../../sync/sync.module';
import { GbpClient } from './gbp.client';
import { GbpController } from './gbp.controller';
import { GbpQueryService } from './gbp.query.service';
import { GbpSyncService } from './gbp.sync.service';

@Module({
  imports: [SyncModule],
  controllers: [GbpController],
  providers: [GbpClient, GbpSyncService, GbpQueryService],
  exports: [GbpQueryService],
})
export class GbpModule {}
