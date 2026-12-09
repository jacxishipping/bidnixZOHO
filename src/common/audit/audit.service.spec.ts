import { Logger } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service';

import { AuditService, type AuditLogInput } from './audit.service';

describe('AuditService', () => {
  const auditLog = { create: jest.fn() };
  let service: AuditService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    auditLog.create.mockResolvedValue({});
    service = new AuditService({ auditLog } as unknown as PrismaService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('persists every provided field', async () => {
    const entry: AuditLogInput = {
      actorUserId: 'user-1',
      actorRole: 'dealer',
      brokerCode: 'BRK',
      method: 'POST',
      path: '/vehicles/1/bid',
      resource: 'vehicle',
      action: 'bid',
      dealerId: 'dealer-1',
      entityId: 'vehicle-1',
      success: true,
      statusCode: 201,
      errorMessage: undefined,
      ipAddress: '10.0.0.1',
      userAgent: 'jest',
      requestData: { amount: 100 },
      responseData: { accepted: true },
    };

    await service.write(entry);

    expect(auditLog.create).toHaveBeenCalledWith({ data: entry });
  });

  it('swallows a failed write so the request is never broken by auditing', async () => {
    auditLog.create.mockRejectedValue(new Error('db down'));

    await expect(
      service.write({ method: 'GET', path: '/x', success: false }),
    ).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalledWith(expect.stringContaining('db down'));
  });

  it('handles non-Error failures', async () => {
    auditLog.create.mockRejectedValue('boom');

    await expect(
      service.write({ method: 'GET', path: '/x', success: false }),
    ).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      expect.stringContaining('Unknown audit write failure'),
    );
  });
});
