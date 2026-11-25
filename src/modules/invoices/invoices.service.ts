import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Invoice, InvoiceStatus, Prisma } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';

import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { InvoiceQueryDto } from './dto/invoice-query.dto';
import { UpdateInvoiceDto } from './dto/update-invoice.dto';

// Valid status transitions: key = current, value = allowed next statuses
const INVOICE_STATUS_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: [InvoiceStatus.issued, InvoiceStatus.cancelled],
  issued: [
    InvoiceStatus.partially_paid,
    InvoiceStatus.paid,
    InvoiceStatus.overdue,
    InvoiceStatus.cancelled,
  ],
  partially_paid: [InvoiceStatus.paid, InvoiceStatus.overdue, InvoiceStatus.cancelled],
  paid: [],
  overdue: [InvoiceStatus.paid, InvoiceStatus.partially_paid, InvoiceStatus.cancelled],
  cancelled: [],
};

export type InvoiceListItem = Invoice & {
  auctionAccount: { id: string; platform: string } | null;
  broker: { id: string; user: { name: string } } | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
  purchase: { id: string; vehicleId: string } | null;
  vehicle: { id: string; lotNumber: string; auctionAccountId: string | null } | null;
};

type InvoiceVisibility = {
  accountIds?: string[];
  ownedDealerIds?: string[];
  canSeeExactFees: boolean;
};

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(dto: CreateInvoiceDto): Promise<InvoiceListItem> {
    if (!dto.dealerId) {
      throw new BadRequestException('dealerId is required');
    }

    const [dealer, auctionAccount, broker, customer, vehicle, purchase] = await Promise.all([
      this.prisma.dealer.findUnique({ where: { id: dto.dealerId } }),
      dto.auctionAccountId
        ? this.prisma.auctionAccount.findUnique({ where: { id: dto.auctionAccountId } })
        : null,
      dto.brokerId ? this.prisma.broker.findUnique({ where: { id: dto.brokerId } }) : null,
      dto.customerId ? this.prisma.customer.findUnique({ where: { id: dto.customerId } }) : null,
      dto.vehicleId ? this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId } }) : null,
      dto.purchaseId ? this.prisma.purchase.findUnique({ where: { id: dto.purchaseId } }) : null,
    ]);

    if (!dealer) {
      throw new BadRequestException('Dealer does not exist');
    }

    if (auctionAccount && auctionAccount.dealerId !== dto.dealerId) {
      throw new BadRequestException('Auction account must belong to the same dealer');
    }

    if (broker && broker.dealerId !== dto.dealerId) {
      throw new BadRequestException('Broker must belong to the same dealer');
    }

    if (customer && customer.dealerId !== dto.dealerId) {
      throw new BadRequestException('Customer must belong to the same dealer');
    }

    if (vehicle && vehicle.dealerId !== dto.dealerId) {
      throw new BadRequestException('Vehicle must belong to the same dealer');
    }

    if (purchase && purchase.dealerId !== dto.dealerId) {
      throw new BadRequestException('Purchase must belong to the same dealer');
    }

    const resolvedAuctionAccountId = dto.auctionAccountId ?? purchase?.auctionAccountId ?? null;

    if (!resolvedAuctionAccountId) {
      throw new BadRequestException('auctionAccountId is required for new invoices');
    }

    if (!auctionAccount || auctionAccount.id !== resolvedAuctionAccountId) {
      const resolvedAuctionAccount = await this.prisma.auctionAccount.findUnique({
        where: { id: resolvedAuctionAccountId },
      });
      if (!resolvedAuctionAccount || resolvedAuctionAccount.dealerId !== dto.dealerId) {
        throw new BadRequestException('Auction account must belong to the same dealer');
      }
    }

    const invoice = await this.prisma.invoice.create({
      data: {
        dealerId: dto.dealerId,
        auctionAccountId: resolvedAuctionAccountId,
        vehicleId: dto.vehicleId ?? purchase?.vehicleId,
        purchaseId: dto.purchaseId,
        brokerId: dto.brokerId,
        customerId: dto.customerId ?? purchase?.customerId,
        externalInvoiceNo: dto.externalInvoiceNo,
        status: dto.status,
        subtotal: dto.subtotal === undefined ? undefined : new Prisma.Decimal(dto.subtotal),
        fees: dto.fees === undefined ? undefined : new Prisma.Decimal(dto.fees),
        total: new Prisma.Decimal(dto.total),
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
        paidAt: dto.paidAt ? new Date(dto.paidAt) : undefined,
        metadata: dto.metadata as Prisma.InputJsonValue | undefined,
      },
      include: {
        auctionAccount: { select: { id: true, platform: true } },
        broker: { select: { id: true, user: { select: { name: true } } } },
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
        purchase: { select: { id: true, vehicleId: true } },
        vehicle: { select: { id: true, lotNumber: true, auctionAccountId: true } },
      },
    });

    await this.activityService.record({
      dealerId: invoice.dealerId,
      brokerId: invoice.brokerId,
      customerId: invoice.customerId,
      vehicleId: invoice.vehicleId ?? undefined,
      invoiceId: invoice.id,
      auctionAccountId: invoice.auctionAccountId ?? undefined,
      type: 'invoice_created',
      title: 'Invoice created',
      body: `Invoice for $${Number(invoice.total).toLocaleString('en-US')} was created.`,
      metadata: {
        status: invoice.status,
        externalInvoiceNo: invoice.externalInvoiceNo,
      },
    });

    return invoice;
  }

  async findAll(
    query: InvoiceQueryDto,
    actor?: AuthUser,
  ): Promise<PaginatedResponse<InvoiceListItem>> {
    const { limit, offset } = normalizePagination(query);
    const visibility = actor ? await this.resolveVisibility(actor) : null;

    if (
      visibility?.ownedDealerIds &&
      query.dealerId &&
      !visibility.ownedDealerIds.includes(query.dealerId)
    ) {
      return { data: [], total: 0, limit, offset };
    }

    if (visibility && !visibility.ownedDealerIds && visibility.accountIds?.length === 0) {
      return { data: [], total: 0, limit, offset };
    }

    const roleScopedDealerFilter = visibility?.ownedDealerIds
      ? (query.dealerId ?? { in: visibility.ownedDealerIds })
      : query.dealerId;

    const where: Prisma.InvoiceWhereInput = {
      dealerId: roleScopedDealerFilter,
      customerId: query.customerId,
      brokerId: query.brokerId,
      auctionAccountId: query.auctionAccountId,
      status: query.status,
      ...(visibility?.accountIds
        ? {
            OR: [
              { auctionAccountId: { in: visibility.accountIds } },
              { vehicle: { is: { auctionAccountId: { in: visibility.accountIds } } } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        include: {
          auctionAccount: { select: { id: true, platform: true } },
          broker: { select: { id: true, user: { select: { name: true } } } },
          customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
          purchase: { select: { id: true, vehicleId: true } },
          vehicle: { select: { id: true, lotNumber: true, auctionAccountId: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return {
      data: data.map((invoice) => this.applyVisibility(invoice, visibility)),
      total,
      limit,
      offset,
    };
  }

  async findAllForUser(
    userId: string,
    query: InvoiceQueryDto,
  ): Promise<PaginatedResponse<InvoiceListItem>> {
    const customer = await this.prisma.customer.findFirst({
      where: { userId },
      select: { id: true },
    });
    if (!customer) {
      return { data: [], total: 0, limit: query.limit ?? 10, offset: query.offset ?? 0 };
    }

    return this.findAll(
      { ...query, customerId: customer.id },
      { id: userId, email: '', role: Role.CUSTOMER },
    );
  }

  async markPastDueInvoices(now = new Date()): Promise<number> {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        status: { in: [InvoiceStatus.issued, InvoiceStatus.partially_paid] },
        dueAt: { lt: now },
        customer: { isNot: null },
      },
      select: {
        id: true,
        total: true,
        customer: { select: { userId: true } },
      },
    });

    const result = await this.prisma.invoice.updateMany({
      where: {
        status: { in: [InvoiceStatus.issued, InvoiceStatus.partially_paid] },
        dueAt: { lt: now },
      },
      data: { status: InvoiceStatus.overdue },
    });

    await Promise.all(
      invoices.map((invoice) =>
        this.notificationsService.createAlert({
          userId: invoice.customer!.userId,
          type: 'invoice_due',
          title: 'Payment is overdue',
          body: `Invoice ${invoice.id.slice(0, 8)} has an overdue balance of $${Number(invoice.total).toLocaleString('en-US')}.`,
          data: { route: '/invoices', invoiceId: invoice.id },
        }),
      ),
    );

    return result.count;
  }

  async findOne(id: string, actor?: AuthUser): Promise<InvoiceListItem> {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        auctionAccount: { select: { id: true, platform: true } },
        broker: { select: { id: true, user: { select: { name: true } } } },
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
        purchase: { select: { id: true, vehicleId: true } },
        vehicle: { select: { id: true, lotNumber: true, auctionAccountId: true } },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    const visibility = actor ? await this.resolveVisibility(actor) : null;

    if (visibility?.ownedDealerIds && !visibility.ownedDealerIds.includes(invoice.dealerId)) {
      throw new NotFoundException('Invoice not found');
    }

    if (visibility?.accountIds && !this.isInvoiceVisible(invoice, visibility.accountIds)) {
      throw new NotFoundException('Invoice not found');
    }

    return this.applyVisibility(invoice, visibility);
  }

  private async resolveVisibility(actor: AuthUser): Promise<InvoiceVisibility | null> {
    if (actor.role === Role.ADMIN) {
      return null;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      return { ownedDealerIds: dealers.map((dealer) => dealer.id), canSeeExactFees: true };
    }

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!broker) {
        return { accountIds: [], canSeeExactFees: true };
      }

      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: broker.dealerId,
          status: 'active',
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
          ],
          canViewInvoices: true,
          OR: [{ brokerId: broker.id }, { brokerId: null, customerId: null }],
        },
        select: { auctionAccountId: true },
      });

      return {
        accountIds: Array.from(new Set(grants.map((grant) => grant.auctionAccountId))),
        canSeeExactFees: true,
      };
    }

    const customer = await this.prisma.customer.findUnique({
      where: { userId: actor.id },
      select: {
        id: true,
        dealerId: true,
        policy: {
          select: {
            canSeeExactFees: true,
          },
        },
      },
    });

    if (!customer) {
      return { accountIds: [], canSeeExactFees: false };
    }

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        dealerId: customer.dealerId,
        status: 'active',
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
        ],
        canViewInvoices: true,
        OR: [{ customerId: customer.id }, { brokerId: null, customerId: null }],
      },
      select: { auctionAccountId: true },
    });

    return {
      accountIds: Array.from(new Set(grants.map((grant) => grant.auctionAccountId))),
      canSeeExactFees: customer.policy?.canSeeExactFees ?? false,
    };
  }

  private isInvoiceVisible(invoice: InvoiceListItem, accountIds: string[]) {
    if (!accountIds.length) {
      return false;
    }

    return Boolean(
      (invoice.auctionAccountId && accountIds.includes(invoice.auctionAccountId)) ||
      (invoice.vehicle?.auctionAccountId && accountIds.includes(invoice.vehicle.auctionAccountId)),
    );
  }

  private applyVisibility(
    invoice: InvoiceListItem,
    visibility: InvoiceVisibility | null,
  ): InvoiceListItem {
    if (!visibility || visibility.canSeeExactFees) {
      return invoice;
    }

    return {
      ...invoice,
      subtotal: null,
      fees: null,
    } as InvoiceListItem;
  }

  async update(id: string, dto: UpdateInvoiceDto, actorUserId?: string): Promise<InvoiceListItem> {
    const existing = await this.prisma.invoice.findUnique({ where: { id } });

    if (!existing) {
      throw new NotFoundException('Invoice not found');
    }

    if (dto.status && dto.status !== existing.status) {
      const allowed = INVOICE_STATUS_TRANSITIONS[existing.status] ?? [];

      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(
          `Invoice cannot transition from '${existing.status}' to '${dto.status}'. Allowed: ${allowed.join(', ') || 'none'}.`,
        );
      }
    }

    const issuedAt = dto.issuedAt
      ? new Date(dto.issuedAt)
      : dto.status === InvoiceStatus.issued && !existing.issuedAt
        ? new Date()
        : undefined;

    const paidAt = dto.paidAt
      ? new Date(dto.paidAt)
      : dto.status === InvoiceStatus.paid && !existing.paidAt
        ? new Date()
        : undefined;

    const invoice = await this.prisma.invoice.update({
      where: { id },
      data: {
        status: dto.status,
        subtotal: dto.subtotal === undefined ? undefined : new Prisma.Decimal(dto.subtotal),
        fees: dto.fees === undefined ? undefined : new Prisma.Decimal(dto.fees),
        total: dto.total === undefined ? undefined : new Prisma.Decimal(dto.total),
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        issuedAt,
        paidAt,
        externalInvoiceNo: dto.externalInvoiceNo,
        metadata: dto.metadata === undefined ? undefined : (dto.metadata as Prisma.InputJsonValue),
      },
      include: {
        auctionAccount: { select: { id: true, platform: true } },
        broker: { select: { id: true, user: { select: { name: true } } } },
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
        purchase: { select: { id: true, vehicleId: true } },
        vehicle: { select: { id: true, lotNumber: true, auctionAccountId: true } },
      },
    });

    if (dto.status && dto.status !== existing.status) {
      await this.activityService.record({
        dealerId: invoice.dealerId,
        actorUserId,
        brokerId: invoice.brokerId,
        customerId: invoice.customerId,
        vehicleId: invoice.vehicleId ?? undefined,
        invoiceId: invoice.id,
        auctionAccountId: invoice.auctionAccountId ?? undefined,
        type: 'invoice_created',
        title: 'Invoice status changed',
        body: `Invoice moved from '${existing.status}' to '${invoice.status}'.`,
        metadata: {
          previousStatus: existing.status,
          nextStatus: invoice.status,
        },
      });
    }

    return invoice;
  }

  async sendStatementEmail(
    id: string,
    actor: AuthUser,
    recipientEmail?: string,
  ): Promise<{ delivered: boolean; recipient: string; message: string }> {
    const invoice = await this.findOne(id, actor);

    let targetEmail = recipientEmail?.trim() || '';
    let customerName = invoice.customer?.user.name ?? 'Customer';

    if (!targetEmail && invoice.customerId) {
      const customerRecord = await this.prisma.customer.findUnique({
        where: { id: invoice.customerId },
        select: { user: { select: { email: true, name: true } } },
      });
      targetEmail = customerRecord?.user.email ?? '';
      if (customerRecord?.user.name) {
        customerName = customerRecord.user.name;
      }
    }

    if (!targetEmail) {
      throw new BadRequestException(
        'No customer email address is available for this invoice. Provide recipientEmail to send.',
      );
    }

    const postedAggregate = await this.prisma.payment.aggregate({
      where: { invoiceId: invoice.id, status: 'posted' },
      _sum: { amount: true },
    });
    const total = Number(invoice.total);
    const amountPaid = Number(postedAggregate._sum.amount ?? 0);
    const balanceDue = Math.max(0, Math.round((total - amountPaid) * 100) / 100);
    const invoiceNumber = invoice.externalInvoiceNo ?? `Invoice ${invoice.id.slice(0, 8)}`;
    const appBaseUrl = (process.env.APP_BASE_URL || 'https://bidnix.io').replace(/\/+$/, '');

    const delivered = await this.notificationsService.sendInvoiceStatementEmail({
      to: targetEmail,
      invoiceNumber,
      customerName,
      lotNumber: invoice.vehicle?.lotNumber ?? null,
      status: invoice.status,
      total,
      amountPaid,
      balanceDue,
      dueDateLabel: invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-US') : 'Open',
      invoiceUrl: `${appBaseUrl}/invoices/${invoice.id}`,
    });

    await this.activityService.record({
      dealerId: invoice.dealerId,
      actorUserId: actor.id,
      customerId: invoice.customerId,
      invoiceId: invoice.id,
      type: 'invoice_created',
      title: delivered ? 'Invoice statement emailed' : 'Invoice email skipped (SMTP unconfigured)',
      body: `Invoice ${invoiceNumber} statement targeted ${targetEmail}.`,
      metadata: { recipient: targetEmail, delivered },
    });

    return {
      delivered,
      recipient: targetEmail,
      message: delivered
        ? `Invoice statement emailed to ${targetEmail}.`
        : `SMTP is not configured on the server yet; preview prepared for ${targetEmail}.`,
    };
  }
}
