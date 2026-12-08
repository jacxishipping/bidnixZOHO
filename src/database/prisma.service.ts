import { INestApplication, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

import { AppConfigService } from '../config/app-config.service';

import { createSoftDeleteReadExtension } from './soft-delete.extension';

type SoftDeleteModel = 'dealer' | 'broker' | 'customer' | 'vehicle' | 'auctionAccount';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: AppConfigService) {
    const url = new URL(config.databaseUrl);
    url.searchParams.set('connection_limit', String(config.databasePoolSize));

    super({
      datasources: {
        db: { url: url.toString() },
      },
    });

    this.logger.log(`Prisma connection pool size: ${config.databasePoolSize}`);
  }

  async onModuleInit() {
    await this.connectWithRetry();
  }

  async enableShutdownHooks(app: INestApplication) {
    process.once('beforeExit', async () => {
      await app.close();
    });
  }

  /**
   * Soft-deletes a record by setting deletedAt instead of removing it.
   * Use this instead of prisma.model.delete() for soft-deletable models.
   */
  async softDelete(model: SoftDeleteModel, where: Record<string, unknown>): Promise<void> {
    await (this[model] as any).update({
      where,
      data: { deletedAt: new Date() },
    });
  }

  /**
   * Returns an extended client that automatically filters out soft-deleted records.
   * All read queries through this accessor exclude records where deletedAt is set.
   */
  get safe() {
    return this.$extends(createSoftDeleteReadExtension());
  }

  private async connectWithRetry(maxAttempts = 5, delayMs = 2000): Promise<void> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        await this.$connect();

        if (attempt > 1) {
          this.logger.log(`Connected to database on attempt ${attempt}.`);
        }

        return;
      } catch (error) {
        lastError = error;
        const message =
          error instanceof Error ? error.message : 'Unknown database connection error';

        this.logger.warn(
          `Database connection attempt ${attempt}/${maxAttempts} failed: ${message}`,
        );

        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }

    throw lastError;
  }
}
