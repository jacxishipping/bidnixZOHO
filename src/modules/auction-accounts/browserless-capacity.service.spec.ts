import { Logger, ServiceUnavailableException } from '@nestjs/common';

import type { RedisCacheService } from '../../common/redis/redis-cache.service';
import type { AppConfigService } from '../../config/app-config.service';

import { BrowserlessCapacityService } from './browserless-capacity.service';

const createClient = () => ({
  ttl: jest.fn().mockResolvedValue(-1),
  incr: jest.fn().mockResolvedValue(1),
  decr: jest.fn().mockResolvedValue(0),
  expire: jest.fn().mockResolvedValue(1),
  del: jest.fn().mockResolvedValue(1),
  mget: jest.fn().mockResolvedValue([]),
  scan: jest.fn().mockResolvedValue(['0', []]),
});

describe('BrowserlessCapacityService', () => {
  const config = {
    browserlessDealerConcurrency: 2,
    browserlessCircuitBreakSeconds: 90,
  } as AppConfigService;
  let client: ReturnType<typeof createClient>;
  let redisCache: { getClient: jest.Mock; set: jest.Mock };
  let service: BrowserlessCapacityService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    client = createClient();
    redisCache = {
      getClient: jest.fn().mockReturnValue(client),
      set: jest.fn().mockResolvedValue(undefined),
    };
    service = new BrowserlessCapacityService(redisCache as unknown as RedisCacheService, config);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('acquire', () => {
    it('takes a lease below the concurrency limit and releases it once', async () => {
      const release = await service.acquire('dealer-1');

      expect(client.incr).toHaveBeenCalledWith('browserless:dealer:dealer-1:leases');
      expect(client.expire).toHaveBeenCalledWith('browserless:dealer:dealer-1:leases', 240);

      await release();
      await release();

      expect(client.decr).toHaveBeenCalledTimes(1);
      expect(client.del).toHaveBeenCalledWith('browserless:dealer:dealer-1:leases');
    });

    it('keeps the lease key while other sessions still hold it', async () => {
      client.decr.mockResolvedValue(1);
      const release = await service.acquire('dealer-1');

      await release();

      expect(client.del).not.toHaveBeenCalled();
    });

    it('refuses to take a lease while the circuit breaker is open', async () => {
      client.ttl.mockResolvedValue(42);

      await expect(service.acquire('dealer-1')).rejects.toThrow(
        'Browserless is temporarily cooling down for this dealer. Retry in 42 seconds.',
      );
      expect(client.incr).not.toHaveBeenCalled();
    });

    it('fails open when Redis is unavailable', async () => {
      client.incr.mockRejectedValue(new Error('redis down'));

      const release = await service.acquire('dealer-1');

      await expect(release()).resolves.toBeUndefined();
      expect(client.decr).not.toHaveBeenCalled();
    });

    it('swallows errors while releasing the lease', async () => {
      const release = await service.acquire('dealer-1');
      client.decr.mockRejectedValue(new Error('redis down'));

      await expect(release()).resolves.toBeUndefined();
    });

    it('gives up with a 503 when the dealer slot stays busy past the retry window', async () => {
      jest.useFakeTimers();
      client.incr.mockResolvedValue(3);

      const acquisition = service.acquire('dealer-1');
      const expectation = expect(acquisition).rejects.toBeInstanceOf(ServiceUnavailableException);
      await jest.advanceTimersByTimeAsync(16000);

      await expectation;
      expect(client.decr).toHaveBeenCalled();
    });

    it('aborts the wait when the circuit opens mid-retry', async () => {
      jest.useFakeTimers();
      client.incr.mockResolvedValueOnce(3).mockResolvedValue(1);
      client.ttl.mockResolvedValueOnce(-1).mockResolvedValue(7);

      const acquisition = service.acquire('dealer-1');
      const expectation = expect(acquisition).rejects.toThrow('Retry in 7 seconds');
      await jest.advanceTimersByTimeAsync(1000);

      await expectation;
    });
  });

  describe('recordRateLimit', () => {
    it('opens the circuit for the configured cooldown', async () => {
      await service.recordRateLimit('dealer-1');

      expect(redisCache.set).toHaveBeenCalledWith(
        'browserless:dealer:dealer-1:circuit',
        'rate_limited',
        90,
      );
    });
  });

  describe('getPressureSnapshot', () => {
    it('reports active leases and cooling-down dealers from Redis', async () => {
      client.scan.mockImplementation(async (_cursor: string, _match: string, pattern: string) => [
        '0',
        pattern === 'browserless:dealer:*:leases'
          ? ['browserless:dealer:dealer-1:leases', 'browserless:dealer:dealer-2:leases']
          : ['browserless:dealer:dealer-1:circuit', 'browserless:dealer:dealer-3:circuit'],
      ]);
      client.mget.mockResolvedValue(['2', '0']);
      client.ttl.mockResolvedValueOnce(30).mockResolvedValueOnce(-2);

      await expect(service.getPressureSnapshot()).resolves.toEqual({
        configuredPerDealerLimit: 2,
        activeLeases: [{ dealerId: 'dealer-1', activeSessions: 2 }],
        unavailableDealers: [{ dealerId: 'dealer-1', retryAfterSeconds: 30 }],
      });
    });

    it('returns an empty snapshot when Redis cannot be read', async () => {
      client.scan.mockRejectedValue(new Error('redis down'));

      await expect(service.getPressureSnapshot()).resolves.toEqual({
        configuredPerDealerLimit: 2,
        activeLeases: [],
        unavailableDealers: [],
      });
    });
  });
});
