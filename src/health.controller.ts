import { Controller, Get } from '@nestjs/common';

import { RedisCacheService } from './common/redis/redis-cache.service';
import { AppConfigService } from './config/app-config.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly redisCache: RedisCacheService,
    private readonly config: AppConfigService,
  ) {}

  @Get()
  async check() {
    const redis = await this.checkRedis();
    const browserless = await this.checkBrowserless();

    const isHealthy = redis.status === 'ok' && browserless.status !== 'error';

    return {
      status: isHealthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      dependencies: {
        redis,
        browserless,
      },
    };
  }

  private async checkRedis(): Promise<{ status: string; latencyMs?: number }> {
    const start = Date.now();
    const ok = await this.redisCache.ping();
    const latencyMs = Date.now() - start;

    return ok
      ? { status: 'ok', latencyMs }
      : { status: 'error' };
  }

  private async checkBrowserless(): Promise<{ status: string; latencyMs?: number }> {
    const wsUrl = this.config.browserlessUrl;
    const token = this.config.browserlessToken;

    if (!wsUrl) {
      return { status: 'not_configured' };
    }

    // Convert ws:// to http:// for the health endpoint
    const httpUrl = wsUrl
      .replace(/^ws:\/\//, 'http://')
      .replace(/^wss:\/\//, 'https://')
      .replace(/\?.*$/, '');
    const healthEndpoint = new URL('/json/version', `${httpUrl}/`);
    if (token) {
      healthEndpoint.searchParams.set('token', token);
    }
    const healthUrl = healthEndpoint.toString();

    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(healthUrl, { signal: controller.signal });
      clearTimeout(timeout);
      const latencyMs = Date.now() - start;

      return response.ok
        ? { status: 'ok', latencyMs }
        : { status: 'error' };
    } catch {
      return { status: 'error' };
    }
  }
}
