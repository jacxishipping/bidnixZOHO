import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

import { RedisCacheService } from '../../common/redis/redis-cache.service';
import { AppConfigService } from '../../config/app-config.service';

const LEASE_TTL_SECONDS = 240;
const ACQUIRE_RETRY_INTERVAL_MS = 1000;
const ACQUIRE_RETRY_TIMEOUT_MS = 15000;

export type BrowserlessPressureSnapshot = {
  configuredPerDealerLimit: number;
  activeLeases: Array<{ dealerId: string; activeSessions: number }>;
  unavailableDealers: Array<{ dealerId: string; retryAfterSeconds: number }>;
};

@Injectable()
export class BrowserlessCapacityService {
  private readonly logger = new Logger(BrowserlessCapacityService.name);

  constructor(
    private readonly redisCache: RedisCacheService,
    private readonly config: AppConfigService,
  ) {}

  async acquire(dealerId: string): Promise<() => Promise<void>> {
    const circuitKey = this.circuitKey(dealerId);
    const circuitTtl = await this.getTtl(circuitKey);
    if (circuitTtl > 0) {
      throw new ServiceUnavailableException(
        `Browserless is temporarily cooling down for this dealer. Retry in ${circuitTtl} seconds.`,
      );
    }

    const leaseKey = this.leaseKey(dealerId);
    const deadline = Date.now() + ACQUIRE_RETRY_TIMEOUT_MS;

    // Retry loop: if the dealer's slot is currently occupied, wait briefly and
    // retry instead of immediately failing with a 503. This handles transient
    // overlaps (e.g. a sync running while the user opens the calendar tab).
    for (;;) {
      try {
        const client = this.redisCache.getClient();
        const activeSessions = await client.incr(leaseKey);
        if (activeSessions === 1) await client.expire(leaseKey, LEASE_TTL_SECONDS);

        if (activeSessions > this.config.browserlessDealerConcurrency) {
          await client.decr(leaseKey);
          // Fall through to the retry/wait logic below.
        } else {
          let released = false;
          return async () => {
            if (released) return;
            released = true;
            try {
              const remaining = await client.decr(leaseKey);
              if (remaining <= 0) await client.del(leaseKey);
            } catch (error) {
              this.logger.warn(
                `Unable to release Browserless capacity for dealer ${dealerId}: ${this.describeError(error)}`,
              );
            }
          };
        }
      } catch (error) {
        if (error instanceof ServiceUnavailableException) throw error;
        this.logger.warn(
          `Browserless capacity check failed open for dealer ${dealerId}: ${this.describeError(error)}`,
        );
        return async () => undefined;
      }

      if (Date.now() >= deadline) {
        throw new ServiceUnavailableException(
          'A Browserless session is already active for this dealer. Wait for it to finish and try again.',
        );
      }

      await new Promise((resolve) => setTimeout(resolve, ACQUIRE_RETRY_INTERVAL_MS));

      // Re-check the circuit breaker after waiting.
      const updatedCircuitTtl = await this.getTtl(circuitKey);
      if (updatedCircuitTtl > 0) {
        throw new ServiceUnavailableException(
          `Browserless is temporarily cooling down for this dealer. Retry in ${updatedCircuitTtl} seconds.`,
        );
      }
    }
  }

  async recordRateLimit(dealerId: string): Promise<void> {
    await this.redisCache.set(
      this.circuitKey(dealerId),
      'rate_limited',
      this.config.browserlessCircuitBreakSeconds,
    );
  }

  async getPressureSnapshot(): Promise<BrowserlessPressureSnapshot> {
    const empty: BrowserlessPressureSnapshot = {
      configuredPerDealerLimit: this.config.browserlessDealerConcurrency,
      activeLeases: [],
      unavailableDealers: [],
    };

    try {
      const client = this.redisCache.getClient();
      const leaseKeys = await this.scanKeys('browserless:dealer:*:leases');
      const circuitKeys = await this.scanKeys('browserless:dealer:*:circuit');
      const [leaseValues, circuitTtls] = await Promise.all([
        leaseKeys.length ? client.mget(leaseKeys) : Promise.resolve([]),
        Promise.all(circuitKeys.map((key) => client.ttl(key))),
      ]);

      return {
        configuredPerDealerLimit: this.config.browserlessDealerConcurrency,
        activeLeases: leaseKeys.flatMap((key, index) => {
          const activeSessions = Number(leaseValues[index] ?? 0);
          const dealerId = this.dealerIdFromKey(key);
          return dealerId && activeSessions > 0 ? [{ dealerId, activeSessions }] : [];
        }),
        unavailableDealers: circuitKeys.flatMap((key, index) => {
          const dealerId = this.dealerIdFromKey(key);
          const retryAfterSeconds = circuitTtls[index] ?? -1;
          return dealerId && retryAfterSeconds > 0 ? [{ dealerId, retryAfterSeconds }] : [];
        }),
      };
    } catch (error) {
      this.logger.warn(`Unable to read Browserless pressure: ${this.describeError(error)}`);
      return empty;
    }
  }

  private async getTtl(key: string) {
    try {
      return await this.redisCache.getClient().ttl(key);
    } catch {
      return -1;
    }
  }

  private async scanKeys(pattern: string): Promise<string[]> {
    const client = this.redisCache.getClient();
    let cursor = '0';
    const keys: string[] = [];
    do {
      const [nextCursor, batch] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', '100');
      cursor = nextCursor;
      keys.push(...batch);
    } while (cursor !== '0');
    return keys;
  }

  private leaseKey(dealerId: string) {
    return `browserless:dealer:${dealerId}:leases`;
  }

  private circuitKey(dealerId: string) {
    return `browserless:dealer:${dealerId}:circuit`;
  }

  private dealerIdFromKey(key: string) {
    return /^browserless:dealer:([^:]+):(leases|circuit)$/.exec(key)?.[1] ?? null;
  }

  private describeError(error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }
}
