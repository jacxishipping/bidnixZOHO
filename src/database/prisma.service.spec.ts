import { Logger } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';

import type { AppConfigService } from '../config/app-config.service';

import { PrismaService } from './prisma.service';
import { createSoftDeleteReadExtension } from './soft-delete.extension';

const mockConnect = jest.fn();
const mockExtends = jest.fn((extension: unknown) => ({ extendedWith: extension }));
const mockUpdate = jest.fn();
const mockConstructor = jest.fn();

jest.mock('@prisma/client', () => ({
  PrismaClient: class {
    constructor(options?: unknown) {
      mockConstructor(options);
    }

    $connect = mockConnect;
    $extends = mockExtends;
    dealer = { update: mockUpdate };
  },
}));

jest.mock('./soft-delete.extension', () => ({
  createSoftDeleteReadExtension: jest.fn(() => 'soft-delete-extension'),
}));

describe('PrismaService', () => {
  let service: PrismaService;
  let config: { databaseUrl: string; databasePoolSize: number };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    config = {
      databaseUrl: 'postgresql://user:pass@localhost:5432/bidnix?schema=public',
      databasePoolSize: 7,
    };
    mockConnect.mockResolvedValue(undefined);
    service = new PrismaService(config as unknown as AppConfigService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('appends the configured connection limit to the database URL', () => {
    expect(mockConstructor).toHaveBeenCalledWith({
      datasources: {
        db: {
          url: 'postgresql://user:pass@localhost:5432/bidnix?schema=public&connection_limit=7',
        },
      },
    });
  });

  it('connects on module init', async () => {
    await service.onModuleInit();

    expect(mockConnect).toHaveBeenCalledTimes(1);
  });

  it('retries the connection with backoff until it succeeds', async () => {
    jest.useFakeTimers();
    mockConnect
      .mockRejectedValueOnce(new Error('db down'))
      .mockRejectedValueOnce(new Error('still down'))
      .mockResolvedValueOnce(undefined);

    const init = service.onModuleInit();
    await jest.advanceTimersByTimeAsync(2000);
    await jest.advanceTimersByTimeAsync(2000);
    await init;

    expect(mockConnect).toHaveBeenCalledTimes(3);
    expect(Logger.prototype.log).toHaveBeenCalledWith('Connected to database on attempt 3.');
  });

  it('throws the last connection error after exhausting attempts', async () => {
    jest.useFakeTimers();
    mockConnect.mockRejectedValue(new Error('db unreachable'));

    const init = service.onModuleInit();
    const assertion = expect(init).rejects.toThrow('db unreachable');
    await jest.advanceTimersByTimeAsync(2000 * 4);
    await assertion;

    expect(mockConnect).toHaveBeenCalledTimes(5);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      'Database connection attempt 5/5 failed: db unreachable',
    );
  });

  it('soft deletes by stamping deletedAt instead of removing the row', async () => {
    await service.softDelete('dealer', { id: 'dealer-1' });

    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'dealer-1' },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('exposes a safe client extended with the soft-delete filter', () => {
    expect(service.safe).toEqual({ extendedWith: 'soft-delete-extension' });
    expect(createSoftDeleteReadExtension).toHaveBeenCalledTimes(1);
  });

  it('closes the app on process exit', async () => {
    const app = { close: jest.fn().mockResolvedValue(undefined) };
    const onceSpy = jest
      .spyOn(process, 'once')
      .mockImplementation((() => process) as unknown as typeof process.once);

    await service.enableShutdownHooks(app as unknown as INestApplication);

    expect(onceSpy).toHaveBeenCalledWith('beforeExit', expect.any(Function));
    const handler = onceSpy.mock.calls[0][1] as () => Promise<void>;
    await handler();
    expect(app.close).toHaveBeenCalledTimes(1);
  });
});
