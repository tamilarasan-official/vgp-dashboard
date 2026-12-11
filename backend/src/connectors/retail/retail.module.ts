import { Module } from '@nestjs/common';
import { SyncModule } from '../../sync/sync.module';
import { RetailClient } from './retail.client';
import { RetailController } from './retail.controller';
import { RetailQueryService } from './retail.query.service';
import { RetailSyncService } from './retail.sync.service';

@Module({
  imports: [SyncModule],
  controllers: [RetailController],
  providers: [RetailClient, RetailSyncService, RetailQueryService],
  exports: [RetailQueryService],
})
export class RetailModule {}
