import { Role } from '@prisma/client';
import { sign } from 'jsonwebtoken';

import { LiveBiddingGateway } from './live-bidding.gateway';

describe('LiveBiddingGateway', () => {
  const jwtSecret = 'test-secret';
  let prisma: { dealer: { findMany: jest.Mock } };
  let redisCache: { get: jest.Mock };
  let gateway: LiveBiddingGateway;

  beforeEach(() => {
    prisma = {
      dealer: {
        findMany: jest.fn().mockResolvedValue([{ id: 'dealer-1' }]),
      },
    };
    redisCache = { get: jest.fn().mockResolvedValue(null) };
    gateway = new LiveBiddingGateway(prisma as any, { jwtSecret } as any, redisCache as any);
  });

  it('rejects an unauthenticated dealer-room join', async () => {
    const client = {
      data: {},
      emit: jest.fn(),
      join: jest.fn(),
    };

    await gateway.handleJoinDealer(client as any, 'dealer-1');

    expect(client.join).not.toHaveBeenCalled();
    expect(client.emit).toHaveBeenCalledWith('error', {
      event: 'joinDealer',
      message: 'Authentication required',
    });
  });

  it('adds a cookie-authenticated dealer to private rooms', async () => {
    const accessToken = sign({ sub: 'dealer-user-1', role: Role.dealer }, jwtSecret);
    const client = {
      id: 'socket-1',
      handshake: { auth: {}, query: {} },
      request: { headers: { cookie: `jxbidding_access_token=${accessToken}` } },
      data: {},
      emit: jest.fn(),
      join: jest.fn(),
      disconnect: jest.fn(),
    };

    await gateway.handleConnection(client as any);

    expect(client.disconnect).not.toHaveBeenCalled();
    expect(client.join).toHaveBeenCalledWith('user:dealer-user-1');
    expect(client.join).toHaveBeenCalledWith('dealer-owner:dealer-1');
  });

  it('sends bid updates only to the broker, dealer owner, and administrators', () => {
    const emittedRooms: string[] = [];
    gateway.server = {
      to: jest.fn((room: string) => {
        emittedRooms.push(room);
        return { emit: jest.fn() };
      }),
    } as any;

    gateway.emitBidUpdate('dealer-1', 'broker-1', {
      bidId: 'bid-1',
      vehicleId: 'vehicle-1',
      amount: 1200,
      brokerId: 'broker-1',
      status: 'submitted',
      createdAt: '2026-07-19T00:00:00.000Z',
    });

    expect(emittedRooms).toEqual(['broker:broker-1', 'dealer-owner:dealer-1', 'admin']);
    expect(emittedRooms).not.toContain('dealer:dealer-1');
    expect(emittedRooms).not.toContain('vehicle:vehicle-1');
  });

  it('publishes worker events over Redis when Socket.IO server is not initialized', () => {
    const publish = jest.fn().mockResolvedValue(undefined);
    const workerGateway = new LiveBiddingGateway(
      prisma as any,
      { jwtSecret } as any,
      { get: jest.fn(), publish } as any,
    );

    workerGateway.emitAuctionSyncComplete('dealer-1', {
      accountId: 'acc-1',
      platform: 'copart',
      vehiclesSynced: 5,
      bidsSynced: 2,
      syncedAt: '2026-07-19T00:00:00.000Z',
    });

    expect(publish).toHaveBeenCalledWith(
      'live-bidding:worker-emit',
      expect.stringContaining('"room":"dealer:dealer-1"'),
    );
  });
});
