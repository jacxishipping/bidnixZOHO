import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BidStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { LiveBiddingGateway } from '../live-bidding/live-bidding.gateway';
import { NotificationsService } from '../notifications/notifications.service';

import { BidsService } from './bids.service';

describe('BidsService', () => {
  let prisma: {
    vehicle: { findUnique: jest.Mock };
    dealer: { findMany: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    customerAccountPolicy: { findUnique: jest.Mock };
    bid: { create: jest.Mock; findUnique: jest.Mock; findMany: jest.Mock; update: jest.Mock; count: jest.Mock };
  };
  let notifications: { createBidStatusAlertForBrokerId: jest.Mock };
  let activity: { record: jest.Mock };
  let liveBidding: { emitBidUpdate: jest.Mock; emitBidStatusChange: jest.Mock };
  let service: BidsService;

  const dealer1 = 'dealer-1';

  beforeEach(() => {
    prisma = {
      vehicle: { findUnique: jest.fn() },
      dealer: { findMany: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      customerAccountPolicy: { findUnique: jest.fn() },
      bid: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn(), count: jest.fn() },
    };

    notifications = {
      createBidStatusAlertForBrokerId: jest.fn().mockResolvedValue(undefined),
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    liveBidding = {
      emitBidUpdate: jest.fn(),
      emitBidStatusChange: jest.fn(),
    };

    service = new BidsService(
      prisma as unknown as PrismaService,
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
      prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: dealer1, customerId: 'customer-1' });

      await expect(service.create({ ...dto, brokerId: undefined as unknown as string })).rejects.toThrow(BadRequestException);
    });

    it('throws when broker does not exist', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: dealer1, customerId: 'customer-1' });
      prisma.broker.findUnique.mockResolvedValue(null);
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('throws when vehicle, broker, and customer belong to different dealers', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: dealer1, customerId: 'customer-1' });
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-2' });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('creates bid and sends notification when all validations pass', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: dealer1, customerId: 'customer-1', lotNumber: 'LOT123' });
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
      expect(notifications.createBidStatusAlertForBrokerId).toHaveBeenCalledWith(
        expect.objectContaining({ brokerId: 'broker-1', lotNumber: 'LOT123' }),
      );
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

      await service.findAll({}, { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER });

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

      await service.findAll({}, { id: 'broker-user-1', email: 'broker@test.com', role: Role.BROKER });

      expect(prisma.bid.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            brokerId: 'broker-1',
            vehicle: {
              dealerId: { in: ['dealer-1'] },
            },
          }),
        }),
      );
    });

    it('scopes customer bid listings to the signed-in customer', async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
      prisma.bid.findMany.mockResolvedValue([]);
      prisma.bid.count.mockResolvedValue(0);

      await service.findAll({}, { id: 'customer-user-1', email: 'customer@test.com', role: Role.CUSTOMER });

      expect(prisma.bid.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            customerId: 'customer-1',
            vehicle: {
              dealerId: { in: ['dealer-1'] },
            },
          }),
        }),
      );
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
      prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: dealer1, lotNumber: 'LOT123' });

      await service.updateStatus('bid-1', { status: BidStatus.won });

      expect(notifications.createBidStatusAlertForBrokerId).toHaveBeenCalledWith(
        expect.objectContaining({ status: BidStatus.won }),
      );
    });
  });
});
