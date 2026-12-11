import { Controller, Get, HttpStatus, Optional, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';

import { RedisCacheService } from './common/redis/redis-cache.service';
import { AppConfigService } from './config/app-config.service';
import { PrismaService } from './database/prisma.service';

type DependencyStatus = 'ok' | 'error' | 'not_configured';

type DependencyHealth = {
  status: DependencyStatus;
  latencyMs?: number;
};

@Controller('health')
@SkipThrottle({ short: true, medium: true, long: true })
export class HealthController {
  constructor(
    private readonly redisCache: RedisCacheService,
    private readonly config: AppConfigService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  @Get()
  async check(@Res({ passthrough: true }) response: Response) {
    return this.respondWithDependencyHealth(response);
  }

  @Get('live')
  live() {
    return {
      status: 'ok',
      service: 'backend',
      environment: this.config.nodeEnv,
      release: this.getReleaseMetadata(),
      runtime: this.getRuntimeMetadata(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) response: Response) {
    return this.respondWithReadiness(response);
  }

  private async respondWithReadiness(response: Response) {
    const [redis, database] = await Promise.all([this.checkRedis(), this.checkDatabase()]);

    const isReady = redis.status === 'ok' && database.status !== 'error';

    response.status(isReady ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);

    return {
      status: isReady ? 'ok' : 'degraded',
      service: 'backend',
      environment: this.config.nodeEnv,
      release: this.getReleaseMetadata(),
      runtime: this.getRuntimeMetadata(),
      timestamp: new Date().toISOString(),
      dependencies: {
        redis,
        ...(database.status !== 'not_configured' ? { database } : {}),
      },
    };
  }

  private async respondWithDependencyHealth(response: Response) {
    const [redis, database, browserless] = await Promise.all([
      this.checkRedis(),
      this.checkDatabase(),
      this.checkBrowserless(),
    ]);

    const isAvailable = redis.status === 'ok' && database.status !== 'error';
    const isFullyHealthy = isAvailable && browserless.status !== 'error';

    // Browserless is required for scraper/live-viewer workflows, but it should not
    // make the whole admin API look unavailable. Keep Redis + PostgreSQL as the hard
    // availability gate and surface Browserless failures as degraded health data.
    response.status(isAvailable ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);

    return {
      status: isFullyHealthy ? 'ok' : 'degraded',
      service: 'backend',
      environment: this.config.nodeEnv,
      release: this.getReleaseMetadata(),
      runtime: this.getRuntimeMetadata(),
      timestamp: new Date().toISOString(),
      dependencies: {
        redis,
        ...(database.status !== 'not_configured' ? { database } : {}),
        browserless,
      },
    };
  }

  private getReleaseMetadata() {
    return {
      version: this.config.appRelease,
      gitSha: this.config.appGitSha ?? null,
      buildTimestamp: this.config.appBuildTimestamp ?? null,
    };
  }

  private getRuntimeMetadata() {
    const memoryUsage = process.memoryUsage();

    return {
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: {
        rss: this.toMegabytes(memoryUsage.rss),
        heapUsed: this.toMegabytes(memoryUsage.heapUsed),
        heapTotal: this.toMegabytes(memoryUsage.heapTotal),
      },
    };
  }

  private toMegabytes(value: number) {
    return Number((value / 1024 / 1024).toFixed(1));
  }

  private async checkDatabase(): Promise<DependencyHealth> {
    if (!this.prisma) {
      return { status: 'not_configured' };
    }

    const start = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', latencyMs: Date.now() - start };
    } catch {
      return { status: 'error' };
    }
  }

  private async checkRedis(): Promise<DependencyHealth> {
    const start = Date.now();
    const ok = await this.redisCache.ping();
    const latencyMs = Date.now() - start;

    return ok ? { status: 'ok', latencyMs } : { status: 'error' };
  }

  private async checkBrowserless(): Promise<DependencyHealth> {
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
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(healthUrl, { signal: controller.signal });
      const latencyMs = Date.now() - start;

      // Some CDP providers (e.g. grid hubs served under /hub) do not expose the
      // Browserless metadata endpoint. Any definitive HTTP answer still proves the
      // endpoint is reachable, so only server errors count as failures.
      return response.status < 500 ? { status: 'ok', latencyMs } : { status: 'error' };
    } catch {
      return { status: 'error' };
    } finally {
      clearTimeout(timeout);
    }
  }
}
