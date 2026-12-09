import { Logger } from '@nestjs/common';
import Redis from 'ioredis';

import { RedisCacheService } from './redis-cache.service';

const mockRedisInstances: Array<Record<string, jest.Mock>> = [];
let mockConnectError: Error | null = null;

const createRedisInstance = () => {
  const instance = {
    on: jest.fn(),
    connect: mockConnectError
      ? jest.fn().mockRejectedValue(mockConnectError)
      : jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn(),
    publish: jest.fn().mockResolvedValue(1),
    get: jest.fn().mockResolvedValue('value'),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    ping: jest.fn().mockResolvedValue('PONG'),
  };
  mockRedisInstances.push(instance);
  return instance;
};

jest.mock('ioredis', () => {
  const RedisMock = jest.fn().mockImplementation(() => createRedisInstance());
  return { __esModule: true, default: RedisMock };
});

const RedisMock = Redis as unknown as jest.Mock;

describe('RedisCacheService', () => {
  const config = { redisUrl: 'redis://localhost:6379' } as never;
  let service: RedisCacheService;

  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockRedisInstances.length = 0;
    mockConnectError = null;
    RedisMock.mockClear();
    service = new RedisCacheService(config);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('onModuleInit', () => {
    it('creates a lazy client, wires the error logger and connects', () => {
      service.onModuleInit();

      expect(RedisMock).toHaveBeenCalledWith('redis://localhost:6379', {
        maxRetriesPerRequest: 3,
        lazyConnect: true,
      });
      const client = mockRedisInstances[0];
      expect(client.on).toHaveBeenCalledWith('error', expect.any(Function));
      expect(client.connect).toHaveBeenCalled();
    });

    it('logs a failed connection attempt instead of throwing', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      mockConnectError = new Error('ECONNREFUSED');

      service.onModuleInit();
      await Promise.resolve();

      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Redis cache connection failed: ECONNREFUSED'),
      );
    });
  });

  describe('onModuleDestroy', () => {
    it('disconnects the client', () => {
      service.onModuleInit();
      const client = mockRedisInstances[0];

      service.onModuleDestroy();

      expect(client.disconnect).toHaveBeenCalledTimes(1);
    });

    it('is safe to call before the client exists', () => {
      expect(() => service.onModuleDestroy()).not.toThrow();
    });
  });

  it('exposes the underlying client', () => {
    service.onModuleInit();

    expect(service.getClient()).toBe(mockRedisInstances[0]);
  });

  it('creates a subscriber client that never drops requests on retry', () => {
    const subscriber = service.createSubscriber();

    expect(RedisMock).toHaveBeenLastCalledWith('redis://localhost:6379', {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    expect(subscriber).toBe(mockRedisInstances[0]);
    expect(mockRedisInstances[0].on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  describe('publish', () => {
    it('publishes the message to the channel', async () => {
      service.onModuleInit();

      await service.publish('live-bids', 'payload');

      expect(mockRedisInstances[0].publish).toHaveBeenCalledWith('live-bids', 'payload');
    });

    it('swallows publish failures', async () => {
      service.onModuleInit();
      mockRedisInstances[0].publish.mockRejectedValueOnce(new Error('down'));

      await expect(service.publish('live-bids', 'payload')).resolves.toBeUndefined();
    });
  });

  describe('get', () => {
    it('returns the stored value', async () => {
      service.onModuleInit();

      await expect(service.get('key')).resolves.toBe('value');
    });

    it('returns null on failure', async () => {
      service.onModuleInit();
      mockRedisInstances[0].get.mockRejectedValueOnce(new Error('down'));

      await expect(service.get('key')).resolves.toBeNull();
    });
  });

  describe('set', () => {
    it('stores the value with a TTL in seconds', async () => {
      service.onModuleInit();

      await service.set('key', 'value', 60);

      expect(mockRedisInstances[0].set).toHaveBeenCalledWith('key', 'value', 'EX', 60);
    });

    it('swallows set failures', async () => {
      service.onModuleInit();
      mockRedisInstances[0].set.mockRejectedValueOnce(new Error('down'));

      await expect(service.set('key', 'value', 60)).resolves.toBeUndefined();
    });
  });

  describe('del', () => {
    it('deletes the key', async () => {
      service.onModuleInit();

      await service.del('key');

      expect(mockRedisInstances[0].del).toHaveBeenCalledWith('key');
    });

    it('swallows delete failures', async () => {
      service.onModuleInit();
      mockRedisInstances[0].del.mockRejectedValueOnce(new Error('down'));

      await expect(service.del('key')).resolves.toBeUndefined();
    });
  });

  describe('ping', () => {
    it('returns true for PONG', async () => {
      service.onModuleInit();

      await expect(service.ping()).resolves.toBe(true);
    });

    it('returns false for other replies', async () => {
      service.onModuleInit();
      mockRedisInstances[0].ping.mockResolvedValueOnce('NOPE');

      await expect(service.ping()).resolves.toBe(false);
    });

    it('returns false when the ping fails', async () => {
      service.onModuleInit();
      mockRedisInstances[0].ping.mockRejectedValueOnce(new Error('down'));

      await expect(service.ping()).resolves.toBe(false);
    });
  });
});
