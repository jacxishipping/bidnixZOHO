import { Module } from '@nestjs/common';

import { RedisCacheModule } from '../../common/redis/redis-cache.module';
import { AppConfigModule } from '../../config/config.module';
import { VehiclesModule } from '../vehicles/vehicles.module';

import { AiInsightsController } from './ai-insights.controller';
import { AiInsightsService } from './ai-insights.service';
import { VinDecoderService } from './vin-decoder.service';

@Module({
  imports: [AppConfigModule, RedisCacheModule, VehiclesModule],
  controllers: [AiInsightsController],
  providers: [AiInsightsService, VinDecoderService],
  exports: [AiInsightsService, VinDecoderService],
})
export class AiInsightsModule {}
