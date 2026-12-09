import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { EventEmitter } from 'events';
import Redis from 'ioredis';

import { RedisIoAdapter } from './redis-io.adapter';

jest.mock('ioredis', () => {
  const { EventEmitter: ActualEmitter } = jest.requireActual('events') as typeof import('events');
  const clients: unknown[] = [];
  const createClient = () => {
    const client = new ActualEmitter() as EventEmitter & {
      duplicate: jest.Mock;
      disconnect: jest.Mock;
    };
    client.disconnect = jest.fn();
    client.duplicate = jest.fn(() => createClient());
    clients.push(client);
    return client;
  };
  const RedisMock = jest.fn(() => createClient());
  (RedisMock as unknown as { clients: unknown[] }).clients = clients;
  return { __esModule: true, default: RedisMock };
});

jest.mock('@socket.io/redis-adapter', () => ({
  createAdapter: jest.fn(() => 'adapter-constructor'),
}));

interface MockRedisClient extends EventEmitter {
  duplicate: jest.Mock;
  disconnect: jest.Mock;
}

const RedisMock = Redis as unknown as jest.Mock & { clients: MockRedisClient[] };
const createAdapterMock = createAdapter as unknown as jest.Mock;

describe('RedisIoAdapter', () => {
  let app: { get: jest.Mock };
  let config: { redisUrl?: string };
  let adapter: RedisIoAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    RedisMock.clients.length = 0;
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    config = { redisUrl: 'redis://localhost:6379' };
    app = { get: jest.fn(() => config) };
    adapter = new RedisIoAdapter(app as unknown as INestApplicationContext);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('warns and keeps the in-memory adapter when REDIS_URL is unset', async () => {
    config.redisUrl = undefined;

    await adapter.connectToRedis();

    expect(RedisMock).not.toHaveBeenCalled();
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      'REDIS_URL is not set — Socket.IO will use the in-memory adapter (single-replica only).',
    );
  });

  it('connects a pub/sub pair and installs the Redis adapter', async () => {
    const connecting = adapter.connectToRedis();

    expect(RedisMock).toHaveBeenCalledWith('redis://localhost:6379', {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    const [pubClient, subClient] = RedisMock.clients;
    expect(pubClient.duplicate).toHaveBeenCalledTimes(1);

    pubClient.emit('ready');
    subClient.emit('ready');
    await connecting;

    expect(createAdapterMock).toHaveBeenCalledWith(pubClient, subClient);
    expect(Logger.prototype.log).toHaveBeenCalledWith(
      'Socket.IO Redis adapter connected — multi-replica WebSockets enabled.',
    );
  });

  it('falls back to the in-memory adapter when a client errors', async () => {
    const connecting = adapter.connectToRedis();
    const [pubClient, subClient] = RedisMock.clients;

    pubClient.emit('error', new Error('ECONNREFUSED'));
    await connecting;
    // The surviving client keeps its readiness timer alive in production;
    // emit an error so the test does not leak a 5s handle.
    subClient.emit('error', new Error('cleanup'));

    expect(createAdapterMock).not.toHaveBeenCalled();
    expect(pubClient.disconnect).toHaveBeenCalled();
    expect(subClient.disconnect).toHaveBeenCalled();
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.stringContaining('Socket.IO Redis adapter unavailable'),
    );
    expect(Logger.prototype.warn).toHaveBeenCalledWith(expect.stringContaining('ECONNREFUSED'));
  });

  it('times out when the clients never become ready', async () => {
    jest.useFakeTimers();
    const connecting = adapter.connectToRedis();

    jest.advanceTimersByTime(5000);
    await connecting;

    expect(createAdapterMock).not.toHaveBeenCalled();
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.stringContaining('timed out after 5000ms'),
    );
  });

  it('only attaches the adapter to the IO server once connected', async () => {
    const server = { adapter: jest.fn() };
    jest.spyOn(IoAdapter.prototype, 'createIOServer').mockReturnValue(server as never);

    adapter.createIOServer(3000);
    expect(server.adapter).not.toHaveBeenCalled();

    const connecting = adapter.connectToRedis();
    RedisMock.clients[0].emit('ready');
    RedisMock.clients[1].emit('ready');
    await connecting;

    adapter.createIOServer(3000);
    expect(server.adapter).toHaveBeenCalledWith('adapter-constructor');
  });

  it('disconnects both clients on dispose', async () => {
    const connecting = adapter.connectToRedis();
    RedisMock.clients[0].emit('ready');
    RedisMock.clients[1].emit('ready');
    await connecting;
    const [pubClient, subClient] = RedisMock.clients;

    await adapter.dispose();
    await adapter.dispose();

    expect(pubClient.disconnect).toHaveBeenCalledTimes(1);
    expect(subClient.disconnect).toHaveBeenCalledTimes(1);
  });
});
