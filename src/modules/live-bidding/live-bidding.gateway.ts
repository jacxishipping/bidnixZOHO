import { Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Role } from '@prisma/client';
import type Redis from 'ioredis';
import { Server, Socket } from 'socket.io';
import { verify, JwtPayload } from 'jsonwebtoken';

import { ACCESS_TOKEN_COOKIE_NAME, getCookieValue } from '../../auth/auth-cookies';
import { getAccessTokenInvalidAfterKey } from '../../auth/session-invalidation';
import { RedisCacheService } from '../../common/redis/redis-cache.service';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';

interface SocketUser {
  id: string;
  role: Role;
}

const resolveGatewayCorsOrigins = (): string[] | boolean => {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (!raw) {
    return process.env.NODE_ENV === 'production' ? false : true;
  }
  if (raw === '*') {
    return process.env.NODE_ENV === 'production' ? false : true;
  }
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const WORKER_EMIT_CHANNEL = 'live-bidding:worker-emit';

@WebSocketGateway({
  namespace: '/live-bidding',
  cors: {
    origin: resolveGatewayCorsOrigins(),
    credentials: true,
  },
})
export class LiveBiddingGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(LiveBiddingGateway.name);
  private workerEmitSubscriber: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: AppConfigService,
    private readonly redisCache: RedisCacheService,
  ) {}

  afterInit() {
    if (typeof this.redisCache?.createSubscriber !== 'function') {
      return;
    }

    const subscriber = this.redisCache.createSubscriber();
    this.workerEmitSubscriber = subscriber;

    subscriber.on('message', (channel: string, rawMessage: string) => {
      if (channel !== WORKER_EMIT_CHANNEL || !this.server) {
        return;
      }
      try {
        const parsed = JSON.parse(rawMessage) as {
          room?: string;
          eventName?: string;
          payload?: unknown;
        };
        if (parsed.room && parsed.eventName) {
          this.server.to(parsed.room).emit(parsed.eventName, parsed.payload);
        }
      } catch (err) {
        this.logger.warn(
          `Malformed worker WebSocket relay payload: ${err instanceof Error ? err.message : err}`,
        );
      }
    });

    subscriber
      .connect()
      .then(() => subscriber.subscribe(WORKER_EMIT_CHANNEL))
      .then(() => {
        this.logger.log(`Subscribed to Redis worker relay channel: ${WORKER_EMIT_CHANNEL}`);
      })
      .catch((err) => {
        this.logger.warn(
          `Failed to subscribe to Redis worker relay channel: ${err instanceof Error ? err.message : err}`,
        );
      });
  }

  onModuleDestroy() {
    this.workerEmitSubscriber?.disconnect();
    this.workerEmitSubscriber = null;
  }

  private emitToRoom(room: string, eventName: string, payload: unknown) {
    if (this.server) {
      this.server.to(room).emit(eventName, payload);
      return;
    }

    if (typeof this.redisCache?.publish === 'function') {
      void this.redisCache.publish(
        WORKER_EMIT_CHANNEL,
        JSON.stringify({ room, eventName, payload }),
      );
      return;
    }

    this.logger.debug(
      `Skipping ${eventName} emit for ${room} because neither Socket.IO server nor Redis publisher is initialized.`,
    );
  }

  private async extractSocketUser(client: Socket): Promise<SocketUser | null> {
    try {
      const token =
        (client.handshake.auth as Record<string, string>)?.token ??
        (client.handshake.query as Record<string, string>)?.token ??
        getCookieValue(client.request, ACCESS_TOKEN_COOKIE_NAME);

      if (!token) return null;

      const payload = verify(token, this.configService.jwtSecret) as JwtPayload & {
        sub: string;
        role: Role;
        iat?: number;
      };
      const invalidAfterValue = await this.redisCache.get(
        getAccessTokenInvalidAfterKey(payload.sub),
      );

      if (invalidAfterValue) {
        const invalidAfter = Number(invalidAfterValue);
        const issuedAt = payload.iat ? payload.iat * 1000 : 0;

        if (!issuedAt || issuedAt < invalidAfter) {
          return null;
        }
      }

      return { id: payload.sub, role: payload.role };
    } catch {
      return null;
    }
  }

  private async resolveAccessibleAccountIds(userId: string, role: Role): Promise<string[] | null> {
    if (role === Role.admin) return null; // null = unrestricted

    if (role === Role.dealer) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: userId },
        select: { id: true },
      });
      const accounts = await this.prisma.auctionAccount.findMany({
        where: { dealerId: { in: dealers.map((d) => d.id) } },
        select: { id: true },
      });
      return accounts.map((a) => a.id);
    }

    const now = new Date();
    const activeGrantBase = {
      status: 'active' as const,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    };

    if (role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId },
        select: { id: true, dealerId: true },
      });
      if (!broker) return [];

      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: broker.dealerId,
          ...activeGrantBase,
          OR: [{ brokerId: broker.id }, { brokerId: null, customerId: null }],
        },
        select: { auctionAccountId: true },
      });
      return [...new Set(grants.map((g) => g.auctionAccountId))];
    }

    if (role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId },
        select: { id: true, dealerId: true },
      });
      if (!customer) return [];

      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: customer.dealerId,
          ...activeGrantBase,
          canViewLiveBids: true,
          OR: [{ customerId: customer.id }, { brokerId: null, customerId: null }],
        },
        select: { auctionAccountId: true },
      });
      return [...new Set(grants.map((g) => g.auctionAccountId))];
    }

    return [];
  }

  async handleConnection(client: Socket) {
    const user = await this.extractSocketUser(client);

    if (!user) {
      client.emit('error', { event: 'connect', message: 'Authentication required' });
      client.disconnect(true);
      return;
    }

    (client.data as Record<string, unknown>).user = user;
    client.join(`user:${user.id}`);

    if (user.role === Role.dealer) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: user.id },
        select: { id: true },
      });
      dealers.forEach((dealer) => client.join(`dealer-owner:${dealer.id}`));
    } else if (user.role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });

      if (broker) {
        client.join(`broker:${broker.id}`);
      }
    } else if (user.role === Role.admin) {
      client.join('admin');
    }

    this.logger.log(`Client connected: ${client.id} role=${user.role}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  // ── Room subscriptions ─────────────────────────────────────────────

  @SubscribeMessage('joinVehicle')
  async handleJoinVehicle(@ConnectedSocket() client: Socket, @MessageBody() vehicleId: string) {
    const user = (client.data as Record<string, unknown>).user as SocketUser | undefined;

    if (!user) {
      client.emit('error', { event: 'joinVehicle', message: 'Authentication required' });
      return;
    }

    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: { auctionAccountId: true },
    });

    if (!vehicle) {
      client.emit('error', { event: 'joinVehicle', message: 'Vehicle not found' });
      return;
    }

    if (vehicle.auctionAccountId) {
      const accessibleIds = await this.resolveAccessibleAccountIds(user.id, user.role);

      if (accessibleIds !== null && !accessibleIds.includes(vehicle.auctionAccountId)) {
        client.emit('error', {
          event: 'joinVehicle',
          message: 'Access denied: no active grant for this vehicle',
        });
        return;
      }
    }

    client.join(`vehicle:${vehicleId}`);
    this.logger.debug(`Client ${client.id} joined vehicle:${vehicleId}`);
  }

  @SubscribeMessage('leaveVehicle')
  handleLeaveVehicle(@ConnectedSocket() client: Socket, @MessageBody() vehicleId: string) {
    client.leave(`vehicle:${vehicleId}`);
  }

  @SubscribeMessage('joinDealer')
  async handleJoinDealer(@ConnectedSocket() client: Socket, @MessageBody() dealerId: string) {
    const user = (client.data as Record<string, unknown>).user as SocketUser | undefined;

    if (!user) {
      client.emit('error', { event: 'joinDealer', message: 'Authentication required' });
      return;
    }

    if (user.role !== Role.admin) {
      if (user.role === Role.dealer) {
        const dealer = await this.prisma.dealer.findFirst({
          where: { id: dealerId, ownerId: user.id },
          select: { id: true },
        });
        if (!dealer) {
          client.emit('error', { event: 'joinDealer', message: 'Access denied: dealer not found' });
          return;
        }
      } else if (user.role === Role.broker) {
        const broker = await this.prisma.broker.findUnique({
          where: { userId: user.id },
          select: { dealerId: true },
        });
        if (!broker || broker.dealerId !== dealerId) {
          client.emit('error', { event: 'joinDealer', message: 'Access denied: dealer mismatch' });
          return;
        }
      } else if (user.role === Role.customer) {
        const customer = await this.prisma.customer.findUnique({
          where: { userId: user.id },
          select: { dealerId: true },
        });
        if (!customer || customer.dealerId !== dealerId) {
          client.emit('error', { event: 'joinDealer', message: 'Access denied: dealer mismatch' });
          return;
        }
      }
    }

    client.join(`dealer:${dealerId}`);
    this.logger.debug(`Client ${client.id} joined dealer:${dealerId}`);
  }

  @SubscribeMessage('leaveDealer')
  handleLeaveDealer(@ConnectedSocket() client: Socket, @MessageBody() dealerId: string) {
    client.leave(`dealer:${dealerId}`);
  }

  @SubscribeMessage('heartbeat')
  handleHeartbeat(@MessageBody() payload?: { clientSentAt?: number }) {
    return {
      clientSentAt: payload?.clientSentAt ?? Date.now(),
      serverTime: Date.now(),
    };
  }

  // ── Emitters ───────────────────────────────────────────────────────

  emitBidUpdate(dealerId: string, brokerId: string, payload: BidUpdatePayload) {
    this.emitBidEvent(dealerId, brokerId, 'bidUpdate', payload);
  }

  emitBidStatusChange(dealerId: string, brokerId: string, payload: BidStatusPayload) {
    this.emitBidEvent(dealerId, brokerId, 'bidStatusChange', payload);
  }

  emitCopartBidResult(dealerId: string, actorUserId: string, payload: CopartBidResultPayload) {
    this.emitBidJobEvent(dealerId, actorUserId, 'copartBidResult', payload);
  }

  emitAuctionSyncComplete(dealerId: string, payload: AuctionSyncPayload) {
    this.emitToRoom(`dealer:${dealerId}`, 'auctionSyncComplete', payload);
  }

  emitJobProgress(dealerId: string, payload: JobProgressPayload) {
    this.emitToRoom(`dealer:${dealerId}`, 'jobProgress', payload);
  }

  emitBidJobProgress(dealerId: string, actorUserId: string, payload: JobProgressPayload) {
    this.emitBidJobEvent(dealerId, actorUserId, 'jobProgress', payload);
  }

  private emitBidJobEvent(
    dealerId: string,
    actorUserId: string,
    eventName: 'copartBidResult' | 'jobProgress',
    payload: CopartBidResultPayload | JobProgressPayload,
  ) {
    this.emitToRoom(`user:${actorUserId}`, eventName, payload);
    this.emitToRoom(`dealer-owner:${dealerId}`, eventName, payload);
    this.emitToRoom('admin', eventName, payload);
  }

  private emitBidEvent(
    dealerId: string,
    brokerId: string,
    eventName: 'bidUpdate' | 'bidStatusChange',
    payload: BidUpdatePayload | BidStatusPayload,
  ) {
    this.emitToRoom(`broker:${brokerId}`, eventName, payload);
    this.emitToRoom(`dealer-owner:${dealerId}`, eventName, payload);
    this.emitToRoom('admin', eventName, payload);
  }
}

export interface BidUpdatePayload {
  bidId: string;
  vehicleId: string;
  amount: number;
  brokerId: string;
  status: string;
  createdAt: string;
}

export interface BidStatusPayload {
  bidId: string;
  vehicleId: string;
  oldStatus: string;
  newStatus: string;
}

export interface CopartBidResultPayload {
  jobId: string;
  accountId: string;
  vehicleId: string;
  lotNumber?: string;
  amount: number;
  accepted: boolean;
  message: string;
  diagnostics?: Array<{ step: string; status: string; message: string }>;
}

export interface AuctionSyncPayload {
  accountId: string;
  platform: string;
  vehiclesSynced: number;
  bidsSynced: number;
  syncedAt: string;
}

export interface JobProgressPayload {
  jobId: string;
  type: 'bid' | 'sync';
  status: 'queued' | 'active' | 'completed' | 'failed';
  progress?: number;
  message?: string;
}
