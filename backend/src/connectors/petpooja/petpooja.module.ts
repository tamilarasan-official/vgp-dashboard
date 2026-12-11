import { Module } from '@nestjs/common';
import { SyncModule } from '../../sync/sync.module';
import { PetpoojaClient } from './petpooja.client';
import { PetpoojaController } from './petpooja.controller';
import { PetpoojaQueryService } from './petpooja.query.service';
import { PetpoojaSyncService } from './petpooja.sync.service';

@Module({
  imports: [SyncModule],
  controllers: [PetpoojaController],
  providers: [PetpoojaClient, PetpoojaSyncService, PetpoojaQueryService],
  exports: [PetpoojaQueryService],
})
export class PetpoojaModule {}
