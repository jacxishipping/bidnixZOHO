import { BadRequestException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { AuctionAccountAccessGrantsService } from './auction-account-access-grants.service';

describe('AuctionAccountAccessGrantsService', () => {
  let prisma: {
    auctionAccount: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    auctionAccountAccessGrant: { create: jest.Mock; findMany: jest.Mock; count: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
  };
  let activity: { record: jest.Mock };
  let service: AuctionAccountAccessGrantsService;

  beforeEach(() => {
    prisma = {
      auctionAccount: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      auctionAccountAccessGrant: { create: jest.fn(), findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new AuctionAccountAccessGrantsService(prisma as unknown as PrismaService, activity as unknown as ActivityService);
  });

  it('creates a broker grant and records activity', async () => {
    prisma.auctionAccount.findUnique.mockResolvedValue({ id: 'account-1', dealerId: 'dealer-1' });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.customer.findUnique.mockResolvedValue(null);
    prisma.auctionAccountAccessGrant.create.mockResolvedValue({
      id: 'grant-1',
      dealerId: 'dealer-1',
      auctionAccountId: 'account-1',
      brokerId: 'broker-1',
      customerId: null,
      status: 'active',
      auctionAccount: { id: 'account-1', platform: 'copart', status: 'connected' },
      broker: { id: 'broker-1', brokerCode: '10000000', user: { name: 'Broker One' } },
      customer: null,
    });

    const result = await service.create({ auctionAccountId: 'account-1', brokerId: 'broker-1', logoutCode: '1234' }, 'actor-1');

    expect(result.id).toBe('grant-1');
    expect(prisma.auctionAccountAccessGrant.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          logoutCodeHash: expect.any(String),
        }),
      }),
    );
    expect(activity.record).toHaveBeenCalledWith(expect.objectContaining({
      type: 'access_grant_created',
      auctionAccountId: 'account-1',
    }));
  });

  it('rejects requests with both brokerId and customerId', async () => {
    await expect(service.create({ auctionAccountId: 'account-1', brokerId: 'broker-1', customerId: 'customer-1' })).rejects.toThrow(BadRequestException);
  });

  it('throws when grant is not found', async () => {
    prisma.auctionAccountAccessGrant.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });
});