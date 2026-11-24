import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

import { AppConfigService } from '../../config/app-config.service';

@Injectable()
export class RedisCacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisCacheService.name);
  private client!: Redis;

  constructor(private readonly config: AppConfigService) {}

  onModuleInit() {
    this.client = new Redis(this.config.redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
    this.client.on('error', (err) => {
      this.logger.warn(`Redis cache client error: ${err.message}`);
    });
    this.client.connect().catch((err) => {
      this.logger.error(`Redis cache connection failed: ${err.message}`);
    });
  }

  onModuleDestroy() {
    this.client?.disconnect();
  }

  getClient(): Redis {
    return this.client;
  }

  createSubscriber(): Redis {
    const subscriber = new Redis(this.config.redisUrl, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    subscriber.on('error', (err) => {
      this.logger.warn(`Redis subscriber client error: ${err.message}`);
    });
    return subscriber;
  }

  async publish(channel: string, message: string): Promise<void> {
    try {
      await this.client?.publish(channel, message);
    } catch (err) {
      this.logger.warn(
        `Redis PUBLISH failed for ${channel}: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch {
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    try {
      await this.client.set(key, value, 'EX', ttlSeconds);
    } catch (err) {
      this.logger.warn(`Redis SET failed for ${key}: ${err instanceof Error ? err.message : err}`);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch {
      // ignore
    }
  }

  async ping(): Promise<boolean> {
    try {
      const result = await this.client.ping();
      return result === 'PONG';
    } catch {
      return false;
    }
  }
}
