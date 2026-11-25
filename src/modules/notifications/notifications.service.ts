import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { BidStatus, NotificationEvent, NotificationType, Prisma } from '@prisma/client';

import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';

import { EmailService } from './email.service';
import { renderBidAlertEmail, renderInvoiceStatementEmail } from './email-templates';
import { NotificationsQueryDto } from './dto/notifications-query.dto';
import { SavePushTokenDto } from './dto/save-push-token.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';

type AlertPayload = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Prisma.InputJsonValue;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
  ) {}

  async savePushToken(userId: string, dto: SavePushTokenDto) {
    const token = dto.token.trim();

    await this.prisma.userPushToken.upsert({
      where: { token },
      update: {
        userId,
        platform: dto.platform,
        lastSeenAt: new Date(),
      },
      create: {
        userId,
        token,
        platform: dto.platform,
      },
    });

    return { saved: true };
  }

  getPreferences(userId: string) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  updatePreferences(userId: string, dto: UpdateNotificationPreferencesDto) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      update: dto,
      create: { userId, ...dto },
    });
  }

  async findAllForUser(
    userId: string,
    query: NotificationsQueryDto,
  ): Promise<PaginatedResponse<NotificationEvent>> {
    const { limit, offset } = normalizePagination(query);
    const where: Prisma.NotificationEventWhereInput = {
      userId,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.notificationEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.notificationEvent.count({ where }),
    ]);

    return { data, total, limit, offset };
  }

  async markRead(userId: string, id: string) {
    const existing = await this.prisma.notificationEvent.findFirst({ where: { id, userId } });

    if (!existing) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notificationEvent.update({
      where: { id },
      data: { readAt: existing.readAt ?? new Date() },
    });
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notificationEvent.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });

    return { updated: result.count };
  }

  async createAlert(payload: AlertPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true },
    });

    if (!user) {
      this.logger.warn(`Skipping notification for missing user ${payload.userId}`);
      return null;
    }

    const preferences = await this.getPreferences(payload.userId);
    if (!this.isNotificationEnabled(payload.type, preferences)) {
      return null;
    }

    const notification = await this.prisma.notificationEvent.create({
      data: {
        userId: payload.userId,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        data: payload.data,
      },
    });

    void this.dispatchPush(payload.userId, notification).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Unknown push delivery error';
      this.logger.warn(`Push delivery failed: ${message}`);
    });

    return notification;
  }

  private isNotificationEnabled(
    type: NotificationType,
    preferences: {
      bidEvents: boolean;
      saleChanges: boolean;
      approvalRequests: boolean;
      paymentDue: boolean;
      syncFailures: boolean;
    },
  ) {
    if (type === NotificationType.bid_won || type === NotificationType.bid_lost) {
      return preferences.saleChanges;
    }
    if (type === NotificationType.bid_approval_requested) return preferences.approvalRequests;
    if (type === NotificationType.invoice_due) return preferences.paymentDue;
    if (type === NotificationType.auction_sync_failed) return preferences.syncFailures;
    if (type === NotificationType.bid_submitted || type === NotificationType.bid_outbid) {
      return preferences.bidEvents;
    }
    return true;
  }

  async createBidAlertForBrokerId(params: {
    brokerId: string;
    type: NotificationType;
    title: string;
    body: string;
    vehicleId: string;
    bidId: string;
    lotNumber?: string | null;
  }) {
    const broker = await this.prisma.broker.findUnique({
      where: { id: params.brokerId },
      select: { userId: true },
    });

    if (!broker) {
      return null;
    }

    const alert = await this.createAlert({
      userId: broker.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      data: {
        type: params.type,
        route: '/vehicles/[id]',
        id: params.vehicleId,
        bidId: params.bidId,
        lotNumber: params.lotNumber ?? null,
      },
    });

    // Send branded transactional email for critical bid events
    const criticalTypes: NotificationType[] = [
      NotificationType.bid_won,
      NotificationType.bid_lost,
      NotificationType.bid_outbid,
    ];
    if (criticalTypes.includes(params.type)) {
      const user = await this.prisma.user.findUnique({
        where: { id: broker.userId },
        select: { email: true },
      });
      if (user?.email) {
        const html = renderBidAlertEmail({
          title: params.title,
          body: params.body,
          lotNumber: params.lotNumber,
          statusLabel: params.type.replace(/_/g, ' '),
        });
        void this.emailService.send(user.email, params.title, html).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Unknown email error';
          this.logger.warn(`Email delivery failed: ${msg}`);
        });
      }
    }

    return alert;
  }

  async createBidAlertForCustomerId(params: {
    customerId: string;
    type: NotificationType;
    title: string;
    body: string;
    vehicleId: string;
    bidId: string;
    lotNumber?: string | null;
    amount?: number | null;
  }) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: params.customerId },
      select: { userId: true },
    });

    if (!customer) {
      return null;
    }

    const alert = await this.createAlert({
      userId: customer.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      data: {
        type: params.type,
        route: '/vehicles/[id]',
        id: params.vehicleId,
        bidId: params.bidId,
        lotNumber: params.lotNumber ?? null,
      },
    });

    const criticalTypes: NotificationType[] = [
      NotificationType.bid_won,
      NotificationType.bid_lost,
      NotificationType.bid_outbid,
    ];
    if (criticalTypes.includes(params.type)) {
      const user = await this.prisma.user.findUnique({
        where: { id: customer.userId },
        select: { email: true },
      });
      if (user?.email) {
        const html = renderBidAlertEmail({
          title: params.title,
          body: params.body,
          lotNumber: params.lotNumber,
          amount: params.amount,
          statusLabel: params.type.replace(/_/g, ' '),
        });
        void this.emailService.send(user.email, params.title, html).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Unknown email error';
          this.logger.warn(`Customer email delivery failed: ${msg}`);
        });
      }
    }

    return alert;
  }

  async createBidStatusAlertForBrokerId(params: {
    brokerId: string;
    customerId?: string | null;
    vehicleId: string;
    bidId: string;
    lotNumber: string;
    amount: number;
    status: BidStatus;
    source: 'desk' | 'copart';
  }) {
    const copy = this.buildBidAlertCopy(params);

    const brokerAlert = await this.createBidAlertForBrokerId({
      brokerId: params.brokerId,
      type: copy.type,
      title: copy.title,
      body: copy.body,
      vehicleId: params.vehicleId,
      bidId: params.bidId,
      lotNumber: params.lotNumber,
    });

    if (params.customerId) {
      await this.createBidAlertForCustomerId({
        customerId: params.customerId,
        type: copy.type,
        title: copy.title,
        body: copy.body,
        vehicleId: params.vehicleId,
        bidId: params.bidId,
        lotNumber: params.lotNumber,
        amount: params.amount,
      }).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Unknown customer alert error';
        this.logger.warn(`Customer bid alert failed: ${msg}`);
      });
    }

    return brokerAlert;
  }

  async sendInvoiceStatementEmail(params: {
    to: string;
    invoiceNumber: string;
    customerName: string;
    lotNumber?: string | null;
    status: string;
    total: number;
    amountPaid: number;
    balanceDue: number;
    dueDateLabel: string;
    invoiceUrl: string;
  }): Promise<boolean> {
    const subject = `Bidnix Invoice Statement — ${params.invoiceNumber}`;
    const html = renderInvoiceStatementEmail(params);
    return this.emailService.send(params.to, subject, html);
  }

  private buildBidAlertCopy(params: {
    lotNumber: string;
    amount: number;
    status: BidStatus;
    source: 'desk' | 'copart';
  }): { type: NotificationType; title: string; body: string } {
    const formattedAmount = `$${params.amount.toLocaleString()}`;

    if (params.status === BidStatus.outbid) {
      return {
        type: NotificationType.bid_outbid,
        title: `Outbid on Lot ${params.lotNumber}`,
        body:
          params.source === 'copart'
            ? `Copart now shows your tracked max bid at ${formattedAmount} below the high bid.`
            : `Your tracked max bid of ${formattedAmount} is now below the high bid.`,
      };
    }

    if (params.status === BidStatus.won) {
      return {
        type: NotificationType.bid_won,
        title: `Lot ${params.lotNumber} marked won`,
        body:
          params.source === 'copart'
            ? `Copart now shows your tracked bid at ${formattedAmount} as the winner.`
            : `Your tracked max bid of ${formattedAmount} is marked as the winner.`,
      };
    }

    if (params.status === BidStatus.lost || params.status === BidStatus.cancelled) {
      return {
        type: NotificationType.bid_lost,
        title: `Lot ${params.lotNumber} closed without you`,
        body:
          params.source === 'copart'
            ? `Copart marked your tracked bid at ${formattedAmount} as not won.`
            : `Your tracked max bid of ${formattedAmount} is marked as not won.`,
      };
    }

    return {
      type: NotificationType.bid_submitted,
      title:
        params.source === 'copart'
          ? `Bid live for Lot ${params.lotNumber}`
          : `Pre-bid submitted for Lot ${params.lotNumber}`,
      body:
        params.source === 'copart'
          ? `Copart shows your tracked max bid at ${formattedAmount} live in the lane.`
          : `Your pre-bid ceiling of ${formattedAmount} is recorded and awaiting the auction outcome.`,
    };
  }

  private async dispatchPush(userId: string, notification: NotificationEvent) {
    const tokens = await this.prisma.userPushToken.findMany({
      where: { userId },
      select: { token: true },
    });

    if (tokens.length === 0) {
      return;
    }

    const messages = tokens.map(({ token }) => ({
      to: token,
      sound: 'default',
      title: notification.title,
      body: notification.body,
      data: notification.data ?? {},
    }));

    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });

    if (!response.ok) {
      throw new Error(`Expo push endpoint returned HTTP ${response.status}`);
    }

    await this.prisma.notificationEvent.update({
      where: { id: notification.id },
      data: { sentAt: new Date() },
    });
  }
}
