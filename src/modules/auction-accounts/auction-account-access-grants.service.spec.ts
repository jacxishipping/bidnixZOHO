import { BadRequestException, NotFoundException } from '@nestjs/common';

import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { AuctionAccountAccessGrantsService } from './auction-account-access-grants.service';

describe('AuctionAccountAccessGrantsService', () => {
  let prisma: {
    auctionAccount: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    auctionAccountAccessGrant: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      findFirst: jest.Mock;
    };
  };
  let activity: { record: jest.Mock };
  let service: AuctionAccountAccessGrantsService;

  beforeEach(() => {
    prisma = {
      auctionAccount: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      auctionAccountAccessGrant: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new AuctionAccountAccessGrantsService(
      prisma as unknown as PrismaService,
      activity as unknown as ActivityService,
    );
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

    const result = await service.create(
      { auctionAccountId: 'account-1', brokerId: 'broker-1', logoutCode: '1234' },
      'actor-1',
    );

    expect(result.id).toBe('grant-1');
    expect(prisma.auctionAccountAccessGrant.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          logoutCodeHash: expect.any(String),
        }),
      }),
    );
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'access_grant_created',
        auctionAccountId: 'account-1',
      }),
    );
  });

  it('rejects requests with both brokerId and customerId', async () => {
    await expect(
      service.create({
        auctionAccountId: 'account-1',
        brokerId: 'broker-1',
        customerId: 'customer-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when grant is not found', async () => {
    prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue(null);

    await expect(
      service.findOne('missing', { id: 'admin-1', email: 'admin@example.com', role: Role.ADMIN }),
    ).rejects.toThrow(NotFoundException);
  });

  it('scopes standalone grant listings to the requesting broker', async () => {
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);
    prisma.auctionAccountAccessGrant.count.mockResolvedValue(0);

    await service.findAll(
      {},
      { id: 'broker-user-1', email: 'broker@example.com', role: Role.BROKER },
    );

    expect(prisma.auctionAccountAccessGrant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ broker: { userId: 'broker-user-1' } }),
      }),
    );
  });

  it('rejects creation when an active grant already exists for the same account and broker', async () => {
    prisma.auctionAccount.findUnique.mockResolvedValue({ id: 'account-1', dealerId: 'dealer-1' });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.customer.findUnique.mockResolvedValue(null);
    // Simulate an existing active grant
    prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue({ id: 'existing-grant-1' });

    await expect(
      service.create({ auctionAccountId: 'account-1', brokerId: 'broker-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  describe('revoke / suspend / reinstate', () => {
    const existingGrant = {
      id: 'grant-1',
      dealerId: 'dealer-1',
      auctionAccountId: 'account-1',
      brokerId: 'broker-1',
      customerId: null,
      status: 'active',
      auctionAccount: { id: 'account-1', platform: 'copart', status: 'connected' },
      broker: { id: 'broker-1', brokerCode: '10000000', user: { name: 'Broker One' } },
      customer: null,
    };

    it('revokes an active grant and records activity', async () => {
      prisma.auctionAccountAccessGrant.findUnique.mockResolvedValue({ ...existingGrant });
      prisma.auctionAccountAccessGrant.update.mockResolvedValue({
        ...existingGrant,
        status: 'revoked',
      });

      const result = await service.revoke('grant-1', 'actor-1');

      expect(result.status).toBe('revoked');
      expect(prisma.auctionAccountAccessGrant.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'revoked' } }),
      );
      expect(activity.record).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'access_grant_updated',
          title: expect.stringContaining('revoked'),
        }),
      );
    });

    it('throws when revoking an already revoked grant', async () => {
      prisma.auctionAccountAccessGrant.findUnique.mockResolvedValue({
        ...existingGrant,
        status: 'revoked',
      });

      await expect(service.revoke('grant-1')).rejects.toThrow(BadRequestException);
    });

    it('suspends an active grant', async () => {
      prisma.auctionAccountAccessGrant.findUnique.mockResolvedValue({ ...existingGrant });
      prisma.auctionAccountAccessGrant.update.mockResolvedValue({
        ...existingGrant,
        status: 'suspended',
      });

      const result = await service.suspend('grant-1', 'actor-1');

      expect(result.status).toBe('suspended');
    });

    it('throws when suspending a revoked grant', async () => {
      prisma.auctionAccountAccessGrant.findUnique.mockResolvedValue({
        ...existingGrant,
        status: 'revoked',
      });

      await expect(service.suspend('grant-1')).rejects.toThrow(BadRequestException);
    });

    it('reinstates a suspended grant', async () => {
      prisma.auctionAccountAccessGrant.findUnique.mockResolvedValue({
        ...existingGrant,
        status: 'suspended',
      });
      prisma.auctionAccountAccessGrant.update.mockResolvedValue({
        ...existingGrant,
        status: 'active',
      });

      const result = await service.reinstate('grant-1', 'actor-1');

      expect(result.status).toBe('active');
    });

    it('throws when reinstating a non-suspended grant', async () => {
      prisma.auctionAccountAccessGrant.findUnique.mockResolvedValue({
        ...existingGrant,
        status: 'active',
      });

      await expect(service.reinstate('grant-1')).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException for revoke on missing grant', async () => {
      prisma.auctionAccountAccessGrant.findUnique.mockResolvedValue(null);

      await expect(service.revoke('missing')).rejects.toThrow(NotFoundException);
    });
  });
});
