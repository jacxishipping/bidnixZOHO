import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { BidSource, BidStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';
import { AccessResolutionService } from '../access-resolution/access-resolution.service';
import { ActivityService } from '../activity/activity.service';
import { LiveBiddingGateway } from '../live-bidding/live-bidding.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { QueueService } from '../queue/queue.service';

import { BidsService } from './bids.service';

describe('BidsService', () => {
  let prisma: {
    vehicle: { findUnique: jest.Mock };
    dealer: { findMany: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    user: { findMany: jest.Mock };
    customerAccountPolicy: { findUnique: jest.Mock };
    bid: {
      create: jest.Mock;
      findUnique: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
    auctionAccountAccessGrant: { findFirst: jest.Mock; findMany: jest.Mock };
  };
  let notifications: { createBidStatusAlertForBrokerId: jest.Mock; createAlert: jest.Mock };
  let activity: { record: jest.Mock };
  let liveBidding: { emitBidUpdate: jest.Mock; emitBidStatusChange: jest.Mock };
  let accessResolution: {
    resolveAccessibleAccounts: jest.Mock;
    hasActiveGrantForAccount: jest.Mock;
  };
  let service: BidsService;

  const dealer1 = 'dealer-1';

  beforeEach(() => {
    prisma = {
      vehicle: { findUnique: jest.fn() },
      dealer: { findMany: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      customerAccountPolicy: { findUnique: jest.fn() },
      bid: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      auctionAccountAccessGrant: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'grant-1', canPlacePreBids: true, canPlaceLiveBids: true }),
      },
    };

    notifications = {
      createBidStatusAlertForBrokerId: jest.fn().mockResolvedValue(undefined),
      createAlert: jest.fn().mockResolvedValue(undefined),
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    liveBidding = {
      emitBidUpdate: jest.fn(),
      emitBidStatusChange: jest.fn(),
    };

    accessResolution = {
      resolveAccessibleAccounts: jest.fn().mockResolvedValue(['account-1']),
      hasActiveGrantForAccount: jest.fn().mockResolvedValue(true),
    };

    service = new BidsService(
      prisma as unknown as PrismaService,
      accessResolution as unknown as AccessResolutionService,
      activity as unknown as ActivityService,
      notifications as unknown as NotificationsService,
      liveBidding as unknown as LiveBiddingGateway,
    );
  });

  describe('create', () => {
    const dto = {
      vehicleId: 'vehicle-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      amount: 5000,
    };

    it('throws when vehicle does not exist', async () => {
      prisma.vehicle.findUnique.mockResolvedValue(null);

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('throws when broker is not provided', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
      });

      await expect(
        service.create({ ...dto, brokerId: undefined as unknown as string }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws when broker does not exist', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
      });
      prisma.broker.findUnique.mockResolvedValue(null);
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('throws when vehicle, broker, and customer belong to different dealers', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
      });
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-2' });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('creates bid and sends notification when all validations pass', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
        lotNumber: 'LOT123',
      });
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: dealer1 });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });
      prisma.customerAccountPolicy.findUnique.mockResolvedValue(null);

      const createdBid = {
        id: 'bid-1',
        vehicleId: 'vehicle-1',
        brokerId: 'broker-1',
        customerId: 'customer-1',
        amount: new Decimal(5000),
        status: BidStatus.pending,
        source: 'desk',
        auctionAccountId: null,
        accessGrantId: null,
        enteredByUserId: null,
        requestedAmount: new Decimal(5000),
        approvedAmount: new Decimal(5000),
        maxAllowedAmount: null,
        rejectedReason: null,
        createdAt: new Date(),
      };
      prisma.bid.create.mockResolvedValue(createdBid);
      prisma.bid.findMany.mockResolvedValue([]);

      const result = await service.create(dto);

      expect(result.id).toBe('bid-1');
      expect(prisma.bid.create).toHaveBeenCalled();
      expect(activity.record).toHaveBeenCalledWith(
        expect.objectContaining({ auctionAccountId: undefined, actorUserId: undefined }),
      );
      expect(notifications.createBidStatusAlertForBrokerId).toHaveBeenCalledWith(
        expect.objectContaining({ brokerId: 'broker-1', lotNumber: 'LOT123' }),
      );
    });

    it('rejects a broker actor trying to place a bid as another broker', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
      });
      prisma.broker.findUnique.mockImplementation(
        ({ where }: { where: { id?: string; userId?: string } }) => {
          if (where.userId) {
            return Promise.resolve({ id: 'broker-self' });
          }

          return Promise.resolve({ id: where.id, dealerId: dealer1 });
        },
      );

      await expect(
        service.create(dto, {
          id: 'broker-user-1',
          email: 'broker@example.com',
          role: Role.BROKER,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('accepts a customer-specific grant for the vehicle auction account', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
        lotNumber: 'LOT123',
        auctionAccountId: 'account-1',
      });
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: dealer1 });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });
      prisma.customerAccountPolicy.findUnique.mockResolvedValue(null);
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
        {
          id: 'grant-customer',
          brokerId: null,
          customerId: 'customer-1',
          canPlacePreBids: true,
          canPlaceLiveBids: true,
          status: 'active',
          startsAt: null,
          endsAt: null,
        },
      ]);
      prisma.bid.create.mockResolvedValue({
        id: 'bid-1',
        vehicleId: 'vehicle-1',
        brokerId: 'broker-1',
        customerId: 'customer-1',
        amount: new Decimal(5000),
        status: BidStatus.pending,
        source: 'desk',
        auctionAccountId: 'account-1',
        accessGrantId: 'grant-customer',
        enteredByUserId: null,
        requestedAmount: new Decimal(5000),
        approvedAmount: new Decimal(5000),
        maxAllowedAmount: null,
        rejectedReason: null,
        createdAt: new Date(),
      });
      prisma.bid.findMany.mockResolvedValue([]);

      const result = await service.create(dto);

      expect(result.accessGrantId).toBe('grant-customer');
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when bid does not exist', async () => {
      prisma.bid.findUnique.mockResolvedValue(null);

      await expect(service.findOne('nonexistent')).rejects.toThrow(NotFoundException);
    });

    it('returns bid with history', async () => {
      const bid = {
        id: 'bid-1',
        vehicleId: 'vehicle-1',
        brokerId: 'broker-1',
        customerId: 'customer-1',
        amount: new Decimal(5000),
        status: BidStatus.pending,
        source: 'desk',
        auctionAccountId: null,
        accessGrantId: null,
        enteredByUserId: null,
        requestedAmount: new Decimal(5000),
        approvedAmount: new Decimal(5000),
        maxAllowedAmount: null,
        rejectedReason: null,
        createdAt: new Date(),
      };
      prisma.bid.findUnique.mockResolvedValue(bid);
      prisma.bid.findMany.mockResolvedValue([bid]);

      const result = await service.findOne('bid-1');

      expect(result.bidHistory).toHaveLength(1);
    });
  });

  describe('findAll', () => {
    it('scopes dealer bid listings to owned dealers', async () => {
      prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.bid.count.mockResolvedValue(0);

      await service.findAll(
        {},
        { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER },
      );

      expect(prisma.bid.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            vehicle: {
              dealerId: { in: ['dealer-1'] },
            },
          }),
        }),
      );
    });

    it('scopes broker bid listings to the signed-in broker', async () => {
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.bid.count.mockResolvedValue(0);

      await service.findAll(
        {},
        { id: 'broker-user-1', email: 'broker@test.com', role: Role.BROKER },
      );

      expect(prisma.bid.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            brokerId: 'broker-1',
            source: { not: BidSource.sync },
            vehicle: {
              auctionAccountId: { in: ['account-1'] },
              dealerId: { in: ['dealer-1'] },
            },
          }),
        }),
      );
    });

    it('returns no broker bids when no active auction account grants exist', async () => {
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
      accessResolution.resolveAccessibleAccounts.mockResolvedValue([]);

      const result = await service.findAll(
        {},
        { id: 'broker-user-1', email: 'broker@test.com', role: Role.BROKER },
      );

      expect(result.total).toBe(0);
      expect(prisma.bid.findMany).not.toHaveBeenCalled();
    });

    it('scopes customer bid listings to the signed-in customer', async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.bid.count.mockResolvedValue(0);

      await service.findAll(
        {},
        { id: 'customer-user-1', email: 'customer@test.com', role: Role.CUSTOMER },
      );

      expect(prisma.bid.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            customerId: 'customer-1',
            source: { not: BidSource.sync },
            vehicle: {
              auctionAccountId: { in: ['account-1'] },
              dealerId: { in: ['dealer-1'] },
            },
          }),
        }),
      );
    });

    it('keeps imported Copart records in dealer listings for review', async () => {
      prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.bid.count.mockResolvedValue(0);

      await service.findAll(
        {},
        { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER },
      );

      expect(prisma.bid.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            source: undefined,
          }),
        }),
      );
    });
  });

  describe('findOne', () => {
    it('does not expose an imported Copart record to a broker by ID', async () => {
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
      prisma.bid.findUnique.mockResolvedValue({
        id: 'bid-1',
        vehicleId: 'vehicle-1',
        brokerId: 'sync-broker-1',
        customerId: 'sync-customer-1',
        amount: new Decimal(5000),
        status: BidStatus.submitted,
        source: BidSource.sync,
      });

      await expect(
        service.findOne('bid-1', {
          id: 'broker-user-1',
          email: 'broker@test.com',
          role: Role.BROKER,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('does not expose a broker bid when the auction account grant is missing', async () => {
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
      prisma.bid.findUnique.mockResolvedValue({
        id: 'bid-1',
        vehicleId: 'vehicle-1',
        brokerId: 'broker-1',
        customerId: 'customer-1',
        amount: new Decimal(5000),
        status: BidStatus.submitted,
        source: 'desk',
        auctionAccountId: 'account-2',
      });
      accessResolution.hasActiveGrantForAccount.mockResolvedValue(false);

      await expect(
        service.findOne('bid-1', {
          id: 'broker-user-1',
          email: 'broker@test.com',
          role: Role.BROKER,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateStatus', () => {
    it('sends notification when status changes', async () => {
      const bid = {
        id: 'bid-1',
        vehicleId: 'vehicle-1',
        brokerId: 'broker-1',
        customerId: 'customer-1',
        amount: new Decimal(5000),
        status: BidStatus.pending,
        source: 'desk',
        auctionAccountId: null,
        accessGrantId: null,
        enteredByUserId: null,
        requestedAmount: new Decimal(5000),
        approvedAmount: new Decimal(5000),
        maxAllowedAmount: null,
        rejectedReason: null,
        createdAt: new Date(),
      };

      // findOne call
      prisma.bid.findUnique.mockResolvedValue(bid);
      prisma.bid.findMany.mockResolvedValue([]);

      const updatedBid = { ...bid, status: BidStatus.won };
      prisma.bid.update.mockResolvedValue(updatedBid);
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        lotNumber: 'LOT123',
      });

      await service.updateStatus('bid-1', { status: BidStatus.won });

      expect(notifications.createBidStatusAlertForBrokerId).toHaveBeenCalledWith(
        expect.objectContaining({ status: BidStatus.won }),
      );
    });
  });

  describe('customer policy enforcement', () => {
    const baseDto = {
      vehicleId: 'vehicle-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      amount: 3000,
      source: 'live_lane' as never,
    };

    const mockCreatedBid = {
      id: 'bid-live',
      vehicleId: 'vehicle-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      amount: new Decimal(3000),
      status: BidStatus.pending,
      source: 'live_lane',
      auctionAccountId: null,
      accessGrantId: null,
      enteredByUserId: null,
      requestedAmount: new Decimal(3000),
      approvedAmount: new Decimal(3000),
      maxAllowedAmount: null,
      rejectedReason: null,
      createdAt: new Date(),
    };

    beforeEach(() => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
        lotNumber: 'LOT123',
        auctionAccountId: null,
      });
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: dealer1 });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });
      prisma.bid.create.mockResolvedValue(mockCreatedBid);
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.bid.count.mockResolvedValue(0);
    });

    it('rejects live bid when allowLiveBidding is false', async () => {
      prisma.customerAccountPolicy.findUnique.mockResolvedValue({
        allowPreBidding: true,
        allowLiveBidding: false,
        maxBidAmount: null,
        maxActiveVehicles: null,
        maxDailyBids: null,
      });

      await expect(service.create(baseDto)).rejects.toThrow(BadRequestException);
    });

    it('rejects bid when maxActiveVehicles is exceeded', async () => {
      prisma.customerAccountPolicy.findUnique.mockResolvedValue({
        allowPreBidding: true,
        allowLiveBidding: true,
        maxBidAmount: null,
        maxActiveVehicles: 2,
        maxDailyBids: null,
      });
      // Already has 2 active vehicles (pending/submitted statuses)
      prisma.bid.findMany.mockResolvedValue([{ vehicleId: 'v1' }, { vehicleId: 'v2' }]);

      await expect(service.create({ ...baseDto, source: 'desk' as never })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects bid when maxDailyBids is exceeded', async () => {
      prisma.customerAccountPolicy.findUnique.mockResolvedValue({
        allowPreBidding: true,
        allowLiveBidding: true,
        maxBidAmount: null,
        maxActiveVehicles: null,
        maxDailyBids: 5,
      });
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.bid.count.mockResolvedValue(5);

      await expect(service.create({ ...baseDto, source: 'desk' as never })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('allows bid when within all policy limits', async () => {
      prisma.customerAccountPolicy.findUnique.mockResolvedValue({
        allowPreBidding: true,
        allowLiveBidding: true,
        requireBrokerApproval: false,
        maxBidAmount: null,
        maxActiveVehicles: 5,
        maxDailyBids: 10,
      });
      prisma.bid.findMany.mockResolvedValue([{ vehicleId: 'v1' }]);
      prisma.bid.count.mockResolvedValue(3);

      const result = await service.create(baseDto);
      expect(result.id).toBe('bid-live');
    });

    it('keeps customer-originated bids unapproved until a broker reviews them', async () => {
      prisma.customerAccountPolicy.findUnique.mockResolvedValue({
        allowPreBidding: true,
        allowLiveBidding: true,
        requireBrokerApproval: true,
        maxBidAmount: null,
        maxActiveVehicles: null,
        maxDailyBids: null,
      });

      await service.create(baseDto, {
        id: 'customer-user-1',
        email: 'customer@example.com',
        role: Role.CUSTOMER,
      });

      expect(prisma.bid.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: BidStatus.pending,
            approvedAmount: null,
          }),
        }),
      );
    });
  });

  describe('grant validation on bid creation', () => {
    const dto = {
      vehicleId: 'vehicle-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      amount: 5000,
    };

    const createdBid = {
      id: 'bid-1',
      vehicleId: 'vehicle-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      amount: new Decimal(5000),
      status: BidStatus.pending,
      source: 'desk',
      auctionAccountId: 'account-1',
      accessGrantId: 'grant-1',
      enteredByUserId: null,
      requestedAmount: new Decimal(5000),
      approvedAmount: new Decimal(5000),
      maxAllowedAmount: null,
      rejectedReason: null,
      createdAt: new Date(),
    };

    beforeEach(() => {
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: dealer1 });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });
      prisma.customerAccountPolicy.findUnique.mockResolvedValue(null);
      prisma.bid.create.mockResolvedValue(createdBid);
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.bid.count.mockResolvedValue(0);
    });

    it('rejects bid when no active grant exists for the auction account', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
        lotNumber: 'LOT123',
        auctionAccountId: 'account-1',
      });
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue(null);

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
      await expect(service.create(dto)).rejects.toThrow('No active access grant');
    });

    it('rejects live bid when grant does not allow live bidding', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
        lotNumber: 'LOT123',
        auctionAccountId: 'account-1',
      });
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue({
        id: 'grant-1',
        canPlacePreBids: true,
        canPlaceLiveBids: false,
      });

      await expect(service.create({ ...dto, source: 'live_lane' as never })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects pre-bid when grant does not allow pre-bidding', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
        lotNumber: 'LOT123',
        auctionAccountId: 'account-1',
      });
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
        {
          id: 'grant-1',
          brokerId: 'broker-1',
          customerId: null,
          canPlacePreBids: false,
          canPlaceLiveBids: true,
          status: 'active',
          startsAt: null,
          endsAt: null,
        },
      ]);

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('attaches accessGrantId to bid when grant exists', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
        lotNumber: 'LOT123',
        auctionAccountId: 'account-1',
      });
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
        {
          id: 'grant-1',
          brokerId: 'broker-1',
          customerId: null,
          canPlacePreBids: true,
          canPlaceLiveBids: true,
          status: 'active',
          startsAt: null,
          endsAt: null,
        },
      ]);

      await service.create(dto);

      expect(prisma.bid.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ accessGrantId: 'grant-1' }),
        }),
      );
    });

    it('skips grant check when vehicle has no auctionAccountId', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        customerId: 'customer-1',
        lotNumber: 'LOT123',
        auctionAccountId: null,
      });
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);

      const result = await service.create(dto);
      expect(result.id).toBe('bid-1');
      expect(prisma.auctionAccountAccessGrant.findMany).not.toHaveBeenCalled();
    });

    it('hydrates the submitting user on bid list results', async () => {
      prisma.bid.findMany.mockResolvedValue([
        {
          id: 'bid-1',
          vehicleId: 'vehicle-1',
          brokerId: 'broker-1',
          customerId: 'customer-1',
          amount: new Decimal(5000),
          status: BidStatus.pending,
          createdAt: new Date('2026-08-08T12:00:00.000Z'),
          version: 1,
          source: BidSource.desk,
          auctionAccountId: 'account-1',
          accessGrantId: 'grant-1',
          enteredByUserId: 'user-1',
          requestedAmount: new Decimal(5000),
          approvedAmount: new Decimal(5000),
          maxAllowedAmount: null,
          rejectedReason: null,
          vehicle: {
            id: 'vehicle-1',
            lotNumber: 'LOT123',
            year: 2020,
            make: 'Toyota',
            model: 'Camry',
            imageUrl: null,
            sourceUrl: null,
            dealer: { id: 'dealer-1', name: 'Dealer One' },
          },
          broker: { id: 'broker-1', user: { name: 'Broker One' } },
          customer: { id: 'customer-1', user: { name: 'Customer One' } },
        },
      ]);
      prisma.bid.count.mockResolvedValue(1);
      prisma.user.findMany.mockResolvedValue([
        { id: 'user-1', name: 'Broker Actor', email: 'broker.actor@example.com' },
      ]);

      const result = await service.findAll(
        {},
        { id: 'admin-1', email: 'admin@example.com', role: Role.ADMIN },
      );

      expect(result.data[0]?.submittedBy).toEqual({
        id: 'user-1',
        name: 'Broker Actor',
        email: 'broker.actor@example.com',
      });
      expect(result.data[0]?.dealer).toEqual({ id: 'dealer-1', name: 'Dealer One' });
    });

    it('keeps broker and customer visible for imported bids in admin listings', async () => {
      prisma.bid.findMany.mockResolvedValue([
        {
          id: 'bid-sync-1',
          vehicleId: 'vehicle-1',
          brokerId: 'broker-1',
          customerId: 'customer-1',
          amount: new Decimal(4500),
          status: BidStatus.submitted,
          createdAt: new Date('2026-08-08T13:00:00.000Z'),
          version: 1,
          source: BidSource.sync,
          auctionAccountId: 'account-1',
          accessGrantId: null,
          enteredByUserId: null,
          requestedAmount: null,
          approvedAmount: null,
          maxAllowedAmount: null,
          rejectedReason: null,
          vehicle: {
            id: 'vehicle-1',
            lotNumber: 'LOT999',
            year: 2019,
            make: 'Honda',
            model: 'Accord',
            imageUrl: null,
            sourceUrl: null,
            dealer: { id: 'dealer-1', name: 'Dealer One' },
          },
          broker: { id: 'broker-1', user: { name: 'Broker One' } },
          customer: { id: 'customer-1', user: { name: 'Customer One' } },
        },
      ]);
      prisma.bid.count.mockResolvedValue(1);
      prisma.user.findMany.mockResolvedValue([]);

      const result = await service.findAll(
        {},
        { id: 'admin-1', email: 'admin@example.com', role: Role.ADMIN },
      );

      expect(result.data[0]?.broker).toEqual({ id: 'broker-1', name: 'Broker One' });
      expect(result.data[0]?.customer).toEqual({ id: 'customer-1', name: 'Customer One' });
      expect(result.data[0]?.dealer).toEqual({ id: 'dealer-1', name: 'Dealer One' });
    });
  });

  describe('approveCustomerRequest', () => {
    const brokerActor = {
      id: 'broker-user-1',
      email: 'broker@example.com',
      role: Role.BROKER,
    };

    const pendingBid = {
      id: 'bid-req-1',
      vehicleId: 'vehicle-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      amount: new Decimal(6500),
      status: BidStatus.pending,
      source: BidSource.desk,
      auctionAccountId: 'account-1',
      accessGrantId: 'grant-1',
      enteredByUserId: 'customer-user-1',
      requestedAmount: new Decimal(6500),
      approvedAmount: null,
      maxAllowedAmount: null,
      rejectedReason: null,
      version: 1,
      createdAt: new Date(),
    };

    it('enqueues Copart bid execution when a broker approves a customer request', async () => {
      const queueMock = {
        enqueueBid: jest
          .fn()
          .mockResolvedValue({ jobId: 'job-42', status: 'queued', message: 'ok' }),
      };
      const serviceWithQueue = new BidsService(
        prisma as unknown as PrismaService,
        accessResolution as unknown as AccessResolutionService,
        activity as unknown as ActivityService,
        notifications as unknown as NotificationsService,
        liveBidding as unknown as LiveBiddingGateway,
        queueMock as unknown as QueueService,
      );

      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: dealer1 });
      prisma.bid.findUnique.mockResolvedValue(pendingBid);
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        lotNumber: '98765432',
      });
      prisma.bid.update.mockResolvedValue({
        ...pendingBid,
        status: BidStatus.submitted,
        approvedAmount: new Decimal(6500),
        version: 2,
      });

      const result = await serviceWithQueue.approveCustomerRequest(
        'bid-req-1',
        { approved: true },
        brokerActor,
      );

      expect(result.status).toBe(BidStatus.submitted);
      expect(queueMock.enqueueBid).toHaveBeenCalledWith({
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        lotNumber: '98765432',
        amount: 6500,
        actor: brokerActor,
      });
      expect(activity.record).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ copartJobId: 'job-42' }),
        }),
      );
    });

    it('still completes approval if Copart queue dispatch fails', async () => {
      const queueMock = {
        enqueueBid: jest.fn().mockRejectedValue(new Error('Redis offline')),
      };
      const serviceWithQueue = new BidsService(
        prisma as unknown as PrismaService,
        accessResolution as unknown as AccessResolutionService,
        activity as unknown as ActivityService,
        notifications as unknown as NotificationsService,
        liveBidding as unknown as LiveBiddingGateway,
        queueMock as unknown as QueueService,
      );

      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: dealer1 });
      prisma.bid.findUnique.mockResolvedValue(pendingBid);
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        lotNumber: '98765432',
      });
      prisma.bid.update.mockResolvedValue({
        ...pendingBid,
        status: BidStatus.submitted,
        approvedAmount: new Decimal(6500),
        version: 2,
      });

      const result = await serviceWithQueue.approveCustomerRequest(
        'bid-req-1',
        { approved: true },
        brokerActor,
      );

      expect(result.status).toBe(BidStatus.submitted);
      expect(activity.record).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ copartDispatchError: 'Redis offline' }),
        }),
      );
    });

    it('does not enqueue a Copart bid when the broker rejects the request', async () => {
      const queueMock = { enqueueBid: jest.fn() };
      const serviceWithQueue = new BidsService(
        prisma as unknown as PrismaService,
        accessResolution as unknown as AccessResolutionService,
        activity as unknown as ActivityService,
        notifications as unknown as NotificationsService,
        liveBidding as unknown as LiveBiddingGateway,
        queueMock as unknown as QueueService,
      );

      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: dealer1 });
      prisma.bid.findUnique.mockResolvedValue(pendingBid);
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        lotNumber: '98765432',
      });
      prisma.bid.update.mockResolvedValue({
        ...pendingBid,
        status: BidStatus.cancelled,
        rejectedReason: 'Over budget',
        version: 2,
      });

      const result = await serviceWithQueue.approveCustomerRequest(
        'bid-req-1',
        { approved: false, reason: 'Over budget' },
        brokerActor,
      );

      expect(result.status).toBe(BidStatus.cancelled);
      expect(queueMock.enqueueBid).not.toHaveBeenCalled();
    });
  });
});
