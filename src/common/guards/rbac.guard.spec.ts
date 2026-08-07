import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Reflector } from '@nestjs/core';

import { PrismaService } from '../../database/prisma.service';
import { AccessResource } from '../access/access-resource.enum';

import { RbacGuard } from './rbac.guard';

describe('RbacGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let prisma: {
    dealer: { findMany: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    vehicle: { findUnique: jest.Mock };
    bid: { findUnique: jest.Mock };
    purchase: { findUnique: jest.Mock };
    auctionAccount: { findUnique: jest.Mock };
    auctionAccountAccessGrant: { findUnique: jest.Mock };
    customerAccountPolicy: { findUnique: jest.Mock };
    invoice: { findUnique: jest.Mock };
    payment: { findUnique: jest.Mock };
    activityEvent: { findUnique: jest.Mock };
  };
  let guard: RbacGuard;

  const createContext = (request: Record<string, unknown>): ExecutionContext =>
    ({
      getHandler: () => ({}),
      getClass: () => class TestClass {},
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => undefined,
        getNext: () => undefined,
      }),
    }) as ExecutionContext;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    };

    prisma = {
      dealer: { findMany: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      vehicle: { findUnique: jest.fn() },
      bid: { findUnique: jest.fn() },
      purchase: { findUnique: jest.fn() },
      auctionAccount: { findUnique: jest.fn() },
      auctionAccountAccessGrant: { findUnique: jest.fn() },
      customerAccountPolicy: { findUnique: jest.fn() },
      invoice: { findUnique: jest.fn() },
      payment: { findUnique: jest.fn() },
      activityEvent: { findUnique: jest.fn() },
    };

    guard = new RbacGuard(reflector as unknown as Reflector, prisma as unknown as PrismaService);
  });

  it('blocks dealer access to a vehicle outside owned dealers by path id', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.VEHICLE,
      action: 'read',
    });
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.vehicle.findUnique.mockResolvedValue({ dealerId: 'dealer-2' });

    const context = createContext({
      params: { id: 'vehicle-1' },
      query: {},
      body: {},
      user: { id: 'dealer-owner-1', role: Role.dealer },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('allows dealer access to a vehicle inside owned dealers by path id', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.VEHICLE,
      action: 'read',
    });
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.vehicle.findUnique.mockResolvedValue({ dealerId: 'dealer-1' });

    const context = createContext({
      params: { id: 'vehicle-1' },
      query: {},
      body: {},
      user: { id: 'dealer-owner-1', role: Role.dealer },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('blocks broker access to another brokers bid by path id', async () => {
    reflector.getAllAndOverride.mockReturnValue({ resource: AccessResource.BID, action: 'read' });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.bid.findUnique.mockResolvedValue({
      brokerId: 'broker-2',
      vehicle: { dealerId: 'dealer-1' },
    });

    const context = createContext({
      params: { id: 'bid-1' },
      query: {},
      body: {},
      user: { id: 'broker-user-1', role: Role.broker },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('blocks customer access to another customers purchase by path id', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.PURCHASE,
      action: 'read',
    });
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.purchase.findUnique.mockResolvedValue({
      dealerId: 'dealer-1',
      customerId: 'customer-2',
    });

    const context = createContext({
      params: { id: 'purchase-1' },
      query: {},
      body: {},
      user: { id: 'customer-user-1', role: Role.customer },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('blocks broker write access to auction account grants', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT,
      action: 'write',
    });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'broker-user-1', role: Role.broker },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('blocks customer access to another customers invoice by path id', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.INVOICE,
      action: 'read',
    });
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.invoice.findUnique.mockResolvedValue({ dealerId: 'dealer-1', customerId: 'customer-2' });

    const context = createContext({
      params: { id: 'invoice-1' },
      query: {},
      body: {},
      user: { id: 'customer-user-1', role: Role.customer },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('allows customer access to own policy by path id', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.CUSTOMER_POLICY,
      action: 'read',
    });
    prisma.customer.findUnique
      .mockResolvedValueOnce({ id: 'customer-1', dealerId: 'dealer-1' })
      .mockResolvedValueOnce({ id: 'customer-1', dealerId: 'dealer-1' })
      .mockResolvedValueOnce({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.customerAccountPolicy.findUnique.mockResolvedValue({
      dealerId: 'dealer-1',
      customerId: 'customer-1',
    });

    const context = createContext({
      params: { id: 'policy-1' },
      query: {},
      body: {},
      user: { id: 'customer-user-1', role: Role.customer },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('allows customer to write own policy and injects customerId into the request body', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.CUSTOMER_POLICY,
      action: 'write',
    });
    prisma.customer.findUnique
      .mockResolvedValueOnce({ dealerId: 'dealer-1' })
      .mockResolvedValueOnce({ id: 'customer-1', dealerId: 'dealer-1' });

    const request: {
      params: Record<string, string>;
      query: Record<string, string>;
      body: Record<string, string>;
      user: { id: string; role: Role };
    } = {
      params: {},
      query: {},
      body: {},
      user: { id: 'customer-user-1', role: Role.customer },
    };

    const context = createContext(request);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.body.customerId).toBe('customer-1');
  });

  it('scopes broker grant listings to the assigned dealer and broker profile', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT,
      action: 'read',
    });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });

    const request: {
      params: Record<string, string>;
      query: Record<string, string>;
      body: Record<string, string>;
      user: { id: string; role: Role };
    } = {
      params: {},
      query: {},
      body: {},
      user: { id: 'broker-user-1', role: Role.broker },
    };

    const context = createContext(request);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.query.dealerId).toBe('dealer-1');
    expect(request.query.brokerId).toBe('broker-1');
  });

  it('scopes customer policy listings to the assigned dealer and customer profile', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.CUSTOMER_POLICY,
      action: 'read',
    });
    prisma.customer.findUnique
      .mockResolvedValueOnce({ dealerId: 'dealer-1' })
      .mockResolvedValueOnce({ id: 'customer-1' });

    const request: {
      params: Record<string, string>;
      query: Record<string, string>;
      body: Record<string, string>;
      user: { id: string; role: Role };
    } = {
      params: {},
      query: {},
      body: {},
      user: { id: 'customer-user-1', role: Role.customer },
    };

    const context = createContext(request);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.query.dealerId).toBe('dealer-1');
    expect(request.query.customerId).toBe('customer-1');
    expect(request.body.dealerId).toBe('dealer-1');
    expect(request.body.customerId).toBe('customer-1');
  });

  it('scopes customer invoice listings to the assigned dealer and customer profile', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.INVOICE,
      action: 'read',
    });
    prisma.customer.findUnique
      .mockResolvedValueOnce({ dealerId: 'dealer-1' })
      .mockResolvedValueOnce({ id: 'customer-1' });

    const request: {
      params: Record<string, string>;
      query: Record<string, string>;
      body: Record<string, string>;
      user: { id: string; role: Role };
    } = {
      params: {},
      query: {},
      body: {},
      user: { id: 'customer-user-1', role: Role.customer },
    };

    const context = createContext(request);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.query.dealerId).toBe('dealer-1');
    expect(request.query.customerId).toBe('customer-1');
  });

  it('scopes customer payment listings to the assigned dealer and customer profile', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.PAYMENT,
      action: 'read',
    });
    prisma.customer.findUnique
      .mockResolvedValueOnce({ dealerId: 'dealer-1' })
      .mockResolvedValueOnce({ id: 'customer-1' });

    const request: {
      params: Record<string, string>;
      query: Record<string, string>;
      body: Record<string, string>;
      user: { id: string; role: Role };
    } = {
      params: {},
      query: {},
      body: {},
      user: { id: 'customer-user-1', role: Role.customer },
    };

    const context = createContext(request);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.query.dealerId).toBe('dealer-1');
    expect(request.query.customerId).toBe('customer-1');
  });

  // ── Admin role tests ───────────────────────────────────────────────

  it('allows admin through when no access control metadata is set', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'admin-1', role: Role.admin },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('allows admin read access to vehicles', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.VEHICLE,
      action: 'read',
    });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'admin-1', role: Role.admin },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('blocks admin write access to auction accounts', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.AUCTION_ACCOUNT,
      action: 'write',
    });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'admin-1', role: Role.admin },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('blocks admin write access to bids', async () => {
    reflector.getAllAndOverride.mockReturnValue({ resource: AccessResource.BID, action: 'write' });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'admin-1', role: Role.admin },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('blocks admin from creating brokers directly', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.BROKER,
      action: 'write',
    });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'admin-1', role: Role.admin },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('blocks admin from creating customers directly', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.CUSTOMER,
      action: 'write',
    });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'admin-1', role: Role.admin },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('blocks admin write access to auction account access grants', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT,
      action: 'write',
    });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'admin-1', role: Role.admin },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('allows admin read access to bids', async () => {
    reflector.getAllAndOverride.mockReturnValue({ resource: AccessResource.BID, action: 'read' });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'admin-1', role: Role.admin },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  // ── Dealer hierarchy tests ─────────────────────────────────────────

  it('blocks dealer from creating customers directly', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.CUSTOMER,
      action: 'write',
    });
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);

    const context = createContext({
      params: {},
      query: {},
      body: { dealerId: 'dealer-1' },
      user: { id: 'dealer-owner-1', role: Role.dealer },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('blocks customer write access to vehicles', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.VEHICLE,
      action: 'write',
    });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'customer-user-1', role: Role.customer },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('rejects unauthenticated requests', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.VEHICLE,
      action: 'read',
    });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: undefined as any,
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  // ── ACTIVITY resource tests ─────────────────────────────────────────

  it('blocks broker write to ACTIVITY (system-managed)', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.ACTIVITY,
      action: 'write',
    });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'broker-user-1', role: Role.broker },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('allows broker read access to own activity event', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.ACTIVITY,
      action: 'read',
    });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.activityEvent.findUnique.mockResolvedValue({
      id: 'event-1',
      dealerId: 'dealer-1',
      brokerId: 'broker-1',
      customerId: null,
    });

    const context = createContext({
      params: { id: 'event-1' },
      query: {},
      body: {},
      user: { id: 'broker-user-1', role: Role.broker },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('blocks broker read access to another brokers activity event', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.ACTIVITY,
      action: 'read',
    });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.activityEvent.findUnique.mockResolvedValue({
      id: 'event-2',
      dealerId: 'dealer-1',
      brokerId: 'broker-2',
      customerId: null,
    });

    const context = createContext({
      params: { id: 'event-2' },
      query: {},
      body: {},
      user: { id: 'broker-user-1', role: Role.broker },
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('allows dealer read access to activity events', async () => {
    reflector.getAllAndOverride.mockReturnValue({
      resource: AccessResource.ACTIVITY,
      action: 'read',
    });
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);

    const context = createContext({
      params: {},
      query: {},
      body: {},
      user: { id: 'dealer-owner-1', role: Role.dealer },
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });
});
