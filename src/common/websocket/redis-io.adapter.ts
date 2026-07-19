import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { ServerOptions } from 'socket.io';

import { AppConfigService } from '../../config/app-config.service';

const REDIS_CONNECTION_TIMEOUT_MS = 5000;

/**
 * Socket.IO adapter backed by a Redis pub/sub pair so that events
 * emitted on one backend replica are delivered to clients connected
 * to other replicas. Required for horizontal scaling.
 *
 * Falls back transparently to the in-memory adapter when REDIS_URL is
 * unset — useful for local dev and tests.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private adapterConstructor?: ReturnType<typeof createAdapter>;
  private pubClient?: Redis;
  private subClient?: Redis;

  constructor(private readonly app: INestApplicationContext) {
    super(app);
  }

  private waitForRedisReady(client: Redis, label: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error(`${label} connection timed out after ${REDIS_CONNECTION_TIMEOUT_MS}ms`));
      }, REDIS_CONNECTION_TIMEOUT_MS);

      const cleanup = () => {
        clearTimeout(timeout);
        client.off('ready', onReady);
        client.off('error', onError);
      };
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onError = (error: Error) => {
        cleanup();
        reject(error);
      };

      client.once('ready', onReady);
      client.once('error', onError);
    });
  }

  private disconnectRedisClients(): void {
    this.pubClient?.on('error', () => undefined);
    this.subClient?.on('error', () => undefined);
    this.pubClient?.disconnect();
    this.subClient?.disconnect();
    this.pubClient = undefined;
    this.subClient = undefined;
  }

  async connectToRedis(): Promise<void> {
    const config = this.app.get(AppConfigService);
    const url = config.redisUrl;

    if (!url) {
      this.logger.warn(
        'REDIS_URL is not set — Socket.IO will use the in-memory adapter (single-replica only).',
      );
      return;
    }

    this.pubClient = new Redis(url, { maxRetriesPerRequest: null, enableReadyCheck: false });
    this.subClient = this.pubClient.duplicate();

    try {
      await Promise.all([
        this.waitForRedisReady(this.pubClient, 'Redis pub/sub client'),
        this.waitForRedisReady(this.subClient, 'Redis pub/sub subscriber'),
      ]);
    } catch (error) {
      this.disconnectRedisClients();
      this.logger.warn(
        `Socket.IO Redis adapter unavailable; using the in-memory adapter: ${error instanceof Error ? error.message : error}`,
      );
      return;
    }

    this.adapterConstructor = createAdapter(this.pubClient, this.subClient);
    this.logger.log('Socket.IO Redis adapter connected — multi-replica WebSockets enabled.');
  }

  createIOServer(port: number, options?: ServerOptions): unknown {
    const server = super.createIOServer(port, options);
    if (this.adapterConstructor) {
       
      (server as any).adapter(this.adapterConstructor);
    }
    return server;
  }

  async dispose(): Promise<void> {
    this.disconnectRedisClients();
  }
}
