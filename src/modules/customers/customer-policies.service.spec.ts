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
    expect(prisma.customerAccountPolicy.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { customerId: 'customer-1' },
        create: expect.objectContaining({
          customerId: 'customer-1',
          dealerId: 'dealer-1',
          maxBidAmount: expect.any(Decimal),
        }),
        update: expect.objectContaining({
          maxBidAmount: expect.any(Decimal),
        }),
      }),
    );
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

  it('lists policies using pagination and filters', async () => {
    prisma.customerAccountPolicy.findMany.mockResolvedValue([
      {
        id: 'policy-1',
        customerId: 'customer-1',
      },
    ]);
    prisma.customerAccountPolicy.count.mockResolvedValue(1);

    const result = await service.findAll({ dealerId: 'dealer-1', customerId: 'customer-1' });

    expect(prisma.customerAccountPolicy.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          dealerId: 'dealer-1',
          customerId: 'customer-1',
        },
        orderBy: { updatedAt: 'desc' },
        skip: 0,
        take: 10,
      }),
    );
    expect(prisma.customerAccountPolicy.count).toHaveBeenCalledWith({
      where: {
        dealerId: 'dealer-1',
        customerId: 'customer-1',
      },
    });
    expect(result).toEqual({
      data: [
        {
          id: 'policy-1',
          customerId: 'customer-1',
        },
      ],
      total: 1,
      limit: 10,
      offset: 0,
    });
  });

  it('returns a policy by id', async () => {
    prisma.customerAccountPolicy.findUnique.mockResolvedValue({ id: 'policy-1' });

    await expect(service.findOne('policy-1')).resolves.toEqual({ id: 'policy-1' });
    expect(prisma.customerAccountPolicy.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'policy-1' } }),
    );
  });

  it('throws when policy is not found', async () => {
    prisma.customerAccountPolicy.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });
});
