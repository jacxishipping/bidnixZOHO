import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { AiInsightsModule } from '../ai-insights/ai-insights.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuctionAccountsModule } from '../auction-accounts/auction-accounts.module';
import { BidsModule } from '../bids/bids.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { PaymentsModule } from '../payments/payments.module';
import { VehiclesModule } from '../vehicles/vehicles.module';

import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';

@Module({
  imports: [
    DatabaseModule,
    VehiclesModule,
    AiInsightsModule,
    BidsModule,
    InvoicesModule,
    PaymentsModule,
    AnalyticsModule,
    AuctionAccountsModule,
  ],
  controllers: [McpController],
  providers: [McpService],
  exports: [McpService],
})
export class McpModule {}
