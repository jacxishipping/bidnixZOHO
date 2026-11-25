import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';

import { buildLoggerOptions } from './common/logging/logger.config';
import { IdempotencyInterceptor } from './common/idempotency/idempotency.interceptor';
import { AuthModule } from './auth/auth.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AiInsightsModule } from './modules/ai-insights/ai-insights.module';
import { AdminOperationsModule } from './modules/admin-operations/admin-operations.module';
import { ActivityModule } from './modules/activity/activity.module';
import { AuctionAccountsModule } from './modules/auction-accounts/auction-accounts.module';
import { BidsModule } from './modules/bids/bids.module';
import { BrokerWorkspaceModule } from './modules/broker-workspace/broker-workspace.module';
import { BrokersModule } from './modules/brokers/brokers.module';
import { CommonModule } from './common/common.module';
import { RedisCacheModule } from './common/redis/redis-cache.module';
import { AppConfigModule } from './config/config.module';
import { AppConfigService } from './config/app-config.service';
import { DatabaseModule } from './database/database.module';
import { AccessResolutionModule } from './modules/access-resolution/access-resolution.module';
import { CustomersModule } from './modules/customers/customers.module';
import { DealersModule } from './modules/dealers/dealers.module';
import { LiveBiddingModule } from './modules/live-bidding/live-bidding.module';
import { McpModule } from './modules/mcp/mcp.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ProfileModule } from './modules/profile/profile.module';
import { UsersModule } from './modules/users/users.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';
import { QueueModule } from './modules/queue/queue.module';
import { SchedulerModule } from './modules/scheduler/scheduler.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) =>
        buildLoggerOptions({
          level: config.logLevel,
          nodeEnv: config.nodeEnv,
          release: config.appRelease,
        }),
    }),
    PrometheusModule.register({
      path: '/metrics',
      defaultMetrics: { enabled: true },
    }),
    // Sliding-window rate limits: short burst window protects expensive
    // endpoints; long window catches sustained abuse. Tune per route with
    // @Throttle() when individual endpoints need stricter / looser limits.
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 1000, limit: 10 },
      { name: 'medium', ttl: 10_000, limit: 60 },
      { name: 'long', ttl: 60_000, limit: 600 },
    ]),
    BullModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        connection: { url: config.redisUrl },
        defaultJobOptions: {
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 50 },
        },
      }),
    }),
    CommonModule,
    RedisCacheModule,
    DatabaseModule,
    ActivityModule,
    AiInsightsModule,
    AdminOperationsModule,
    UsersModule,
    AccessResolutionModule,
    DealersModule,
    BrokersModule,
    BrokerWorkspaceModule,
    CustomersModule,
    VehiclesModule,
    BidsModule,
    PurchasesModule,
    InvoicesModule,
    PaymentsModule,
    ProfileModule,
    AuctionAccountsModule,
    AnalyticsModule,
    LiveBiddingModule,
    McpModule,
    NotificationsModule,
    QueueModule,
    SchedulerModule,
    AuthModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: IdempotencyInterceptor,
    },
  ],
})
export class AppModule {}
