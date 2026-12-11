import { Module } from '@nestjs/common';
import { FunsquareModule } from '../connectors/funsquare/funsquare.module';
import { GreythrModule } from '../connectors/greythr/greythr.module';
import { PetpoojaModule } from '../connectors/petpooja/petpooja.module';
import { ZohoModule } from '../connectors/zoho/zoho.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({
  imports: [FunsquareModule, PetpoojaModule, ZohoModule, GreythrModule],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
