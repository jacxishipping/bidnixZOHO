import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { CustomerPoliciesService } from './customer-policies.service';

describe('CustomerPoliciesService', () => {
  let prisma: {
    customer: { findUnique: jest.Mock };
    customerAccountPolicy: {
      upsert: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
    };
  };
  let activity: { record: jest.Mock };
  let service: CustomerPoliciesService;

  beforeEach(() => {
    prisma = {
      customer: { findUnique: jest.fn() },
      customerAccountPolicy: {
        upsert: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new CustomerPoliciesService(
      prisma as unknown as PrismaService,
      activity as unknown as ActivityService,
    );
  });

  it('upserts a customer policy and records activity', async () => {
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.customerAccountPolicy.upsert.mockResolvedValue({
      id: 'policy-1',
      dealerId: 'dealer-1',
      customerId: 'customer-1',
      maxBidAmount: new Decimal(5000),
      customer: { id: 'customer-1', customerCode: '20000001', user: { name: 'Customer One' } },
    });

    const result = await service.upsert(
      { customerId: 'customer-1', maxBidAmount: 5000 },
      'actor-1',
    );

    expect(result.id).toBe('policy-1');
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'policy_updated',
        customerId: 'customer-1',
      }),
    );
  });

  it('rejects unknown customers', async () => {
    prisma.customer.findUnique.mockResolvedValue(null);

    await expect(service.upsert({ customerId: 'missing' })).rejects.toThrow(BadRequestException);
  });

  it('throws when policy is not found', async () => {
    prisma.customerAccountPolicy.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });
});
