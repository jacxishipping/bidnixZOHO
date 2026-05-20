import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { ServerOptions } from 'socket.io';

import { AppConfigService } from '../../config/app-config.service';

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

  async connectToRedis(): Promise<void> {
    const config = this.app.get(AppConfigService);
    const url = config.redisUrl;

    if (!url) {
      this.logger.warn('REDIS_URL is not set — Socket.IO will use the in-memory adapter (single-replica only).');
      return;
    }

    this.pubClient = new Redis(url, { maxRetriesPerRequest: null, enableReadyCheck: false });
    this.subClient = this.pubClient.duplicate();

    await Promise.all([
      new Promise<void>((resolve, reject) => {
        this.pubClient!.once('ready', resolve);
        this.pubClient!.once('error', reject);
      }),
      new Promise<void>((resolve, reject) => {
        this.subClient!.once('ready', resolve);
        this.subClient!.once('error', reject);
      }),
    ]);

    this.adapterConstructor = createAdapter(this.pubClient, this.subClient);
    this.logger.log('Socket.IO Redis adapter connected — multi-replica WebSockets enabled.');
  }

  createIOServer(port: number, options?: ServerOptions): unknown {
    const server = super.createIOServer(port, options);
    if (this.adapterConstructor) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (server as any).adapter(this.adapterConstructor);
    }
    return server;
  }

  async dispose(): Promise<void> {
    this.pubClient?.disconnect();
    this.subClient?.disconnect();
  }
}
