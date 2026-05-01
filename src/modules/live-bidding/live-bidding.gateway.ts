import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/live-bidding',
  cors: { origin: '*' },
})
export class LiveBiddingGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(LiveBiddingGateway.name);

  private emitToRoom(room: string, eventName: string, payload: unknown) {
    if (!this.server) {
      this.logger.debug(`Skipping ${eventName} emit for ${room} because the WebSocket server is not initialized.`);
      return;
    }

    this.server.to(room).emit(eventName, payload);
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  // ── Room subscriptions ─────────────────────────────────────────────

  @SubscribeMessage('joinVehicle')
  handleJoinVehicle(
    @ConnectedSocket() client: Socket,
    @MessageBody() vehicleId: string,
  ) {
    client.join(`vehicle:${vehicleId}`);
    this.logger.debug(`Client ${client.id} joined vehicle:${vehicleId}`);
  }

  @SubscribeMessage('leaveVehicle')
  handleLeaveVehicle(
    @ConnectedSocket() client: Socket,
    @MessageBody() vehicleId: string,
  ) {
    client.leave(`vehicle:${vehicleId}`);
  }

  @SubscribeMessage('joinDealer')
  handleJoinDealer(
    @ConnectedSocket() client: Socket,
    @MessageBody() dealerId: string,
  ) {
    client.join(`dealer:${dealerId}`);
    this.logger.debug(`Client ${client.id} joined dealer:${dealerId}`);
  }

  @SubscribeMessage('leaveDealer')
  handleLeaveDealer(
    @ConnectedSocket() client: Socket,
    @MessageBody() dealerId: string,
  ) {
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

  emitBidUpdate(vehicleId: string, payload: BidUpdatePayload) {
    this.emitToRoom(`vehicle:${vehicleId}`, 'bidUpdate', payload);
  }

  emitBidStatusChange(vehicleId: string, payload: BidStatusPayload) {
    this.emitToRoom(`vehicle:${vehicleId}`, 'bidStatusChange', payload);
  }

  emitCopartBidResult(dealerId: string, payload: CopartBidResultPayload) {
    this.emitToRoom(`dealer:${dealerId}`, 'copartBidResult', payload);
  }

  emitAuctionSyncComplete(dealerId: string, payload: AuctionSyncPayload) {
    this.emitToRoom(`dealer:${dealerId}`, 'auctionSyncComplete', payload);
  }

  emitJobProgress(dealerId: string, payload: JobProgressPayload) {
    this.emitToRoom(`dealer:${dealerId}`, 'jobProgress', payload);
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
