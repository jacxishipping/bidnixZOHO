import { Module } from '@nestjs/common';

import { AppConfigModule } from '../../config/config.module';
import { VehiclesModule } from '../vehicles/vehicles.module';

import { AiInsightsController } from './ai-insights.controller';
import { AiInsightsService } from './ai-insights.service';

@Module({
  imports: [AppConfigModule, VehiclesModule],
  controllers: [AiInsightsController],
  providers: [AiInsightsService],
})
export class AiInsightsModule {}
