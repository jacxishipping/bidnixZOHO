import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Payment, Prisma } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentQueryDto } from './dto/payment-query.dto';
import { UpdatePaymentStatusDto } from './dto/update-payment-status.dto';

export type PaymentListItem = Payment & {
  invoice: {
    id: string;
    total: Prisma.Decimal;
    status: string;
    auctionAccountId: string | null;
    vehicle: { auctionAccountId: string | null } | null;
  };
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
};

type PaymentVisibility = {
  accountIds?: string[];
  ownedDealerIds?: string[];
};

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  async create(dto: CreatePaymentDto): Promise<PaymentListItem> {
    if (!dto.dealerId) {
      throw new BadRequestException('dealerId is required');
    }

    const dealerId = dto.dealerId;

    const invoice = await this.prisma.invoice.findUnique({ where: { id: dto.invoiceId } });
    if (!invoice) {
      throw new BadRequestException('Invoice does not exist');
    }

    if (invoice.dealerId !== dto.dealerId) {
      throw new BadRequestException('Invoice must belong to the same dealer');
    }

    if (invoice.status === 'cancelled' || invoice.status === 'paid') {
      throw new BadRequestException(`Cannot record a payment against a ${invoice.status} invoice`);
    }

    const resolvedAuctionAccountId = invoice.auctionAccountId ?? dto.auctionAccountId ?? null;
    if (!resolvedAuctionAccountId) {
      throw new BadRequestException(
        'auctionAccountId is required when the invoice has no account provenance',
      );
    }

    if (!invoice.auctionAccountId) {
      const account = await this.prisma.auctionAccount.findUnique({
        where: { id: resolvedAuctionAccountId },
      });
      if (!account || account.dealerId !== dto.dealerId) {
        throw new BadRequestException('Auction account must belong to the same dealer');
      }

      await this.prisma.invoice.update({
        where: { id: invoice.id },
        data: { auctionAccountId: resolvedAuctionAccountId },
      });
      invoice.auctionAccountId = resolvedAuctionAccountId;
    }

    const customerId = dto.customerId ?? invoice.customerId ?? undefined;

    if (customerId) {
      const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
      if (!customer || customer.dealerId !== dto.dealerId) {
        throw new BadRequestException('Customer must belong to the same dealer');
      }
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      const createdPayment = await tx.payment.create({
        data: {
          invoiceId: dto.invoiceId,
          dealerId,
          customerId,
          amount: new Prisma.Decimal(dto.amount),
          method: dto.method,
          reference: dto.reference,
          status: dto.status,
          receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : undefined,
        },
        include: {
          invoice: {
            select: {
              id: true,
              total: true,
              status: true,
              auctionAccountId: true,
              vehicle: { select: { auctionAccountId: true } },
            },
          },
          customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
        },
      });

      // Reconcile invoice status atomically when a payment is posted
      if (createdPayment.status === 'posted') {
        await this.reconcileInvoiceStatus(
          createdPayment.invoiceId,
          createdPayment.invoice.total,
          createdPayment.invoice.status,
          tx,
        );
      }

      return createdPayment;
    });

    await this.activityService.record({
      dealerId: payment.dealerId,
      customerId: payment.customerId,
      invoiceId: payment.invoiceId,
      type: 'payment_recorded',
      title: 'Payment recorded',
      body: `Payment of $${Number(payment.amount).toLocaleString('en-US')} was recorded.`,
      metadata: {
        status: payment.status,
        method: payment.method,
        reference: payment.reference,
      },
    });

    return payment;
  }

  async findAll(
    query: PaymentQueryDto,
    actor?: AuthUser,
  ): Promise<PaginatedResponse<PaymentListItem>> {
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

    const where: Prisma.PaymentWhereInput = {
      dealerId: roleScopedDealerFilter,
      customerId: query.customerId,
      invoiceId: query.invoiceId,
      status: query.status,
      ...(visibility?.accountIds
        ? {
            invoice: {
              OR: [
                { auctionAccountId: { in: visibility.accountIds } },
                { vehicle: { is: { auctionAccountId: { in: visibility.accountIds } } } },
              ],
            },
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        include: {
          invoice: {
            select: {
              id: true,
              total: true,
              status: true,
              auctionAccountId: true,
              vehicle: { select: { auctionAccountId: true } },
            },
          },
          customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.payment.count({ where }),
    ]);

    return { data, total, limit, offset };
  }

  async findAllForUser(
    userId: string,
    query: PaymentQueryDto,
  ): Promise<PaginatedResponse<PaymentListItem>> {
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

  async findOne(id: string, actor?: AuthUser): Promise<PaymentListItem> {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        invoice: {
          select: {
            id: true,
            total: true,
            status: true,
            auctionAccountId: true,
            vehicle: { select: { auctionAccountId: true } },
          },
        },
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    const visibility = actor ? await this.resolveVisibility(actor) : null;

    if (visibility?.ownedDealerIds && !visibility.ownedDealerIds.includes(payment.dealerId)) {
      throw new NotFoundException('Payment not found');
    }

    if (visibility?.accountIds && !this.isPaymentVisible(payment, visibility.accountIds)) {
      throw new NotFoundException('Payment not found');
    }

    return payment;
  }

  async updateStatus(
    id: string,
    dto: UpdatePaymentStatusDto,
    actor?: AuthUser,
  ): Promise<PaymentListItem> {
    const existing = await this.findOne(id, actor);
    const previousStatus = existing.status;

    if (previousStatus === dto.status) {
      return existing;
    }

    const updatedPayment = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.payment.update({
        where: { id: existing.id },
        data: { status: dto.status },
        include: {
          invoice: {
            select: {
              id: true,
              total: true,
              status: true,
              auctionAccountId: true,
              vehicle: { select: { auctionAccountId: true } },
            },
          },
          customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
        },
      });

      const invoice = await tx.invoice.findUnique({
        where: { id: existing.invoiceId },
        select: {
          id: true,
          total: true,
          status: true,
          dueAt: true,
          paidAt: true,
        },
      });

      if (invoice && invoice.status !== 'cancelled') {
        await this.reconcileInvoiceStatus(invoice.id, invoice.total, invoice.status, tx, {
          allowReopenPaid: true,
          dueAt: invoice.dueAt,
          existingPaidAt: invoice.paidAt,
        });
      }

      return updated;
    });

    await this.activityService.record({
      dealerId: updatedPayment.dealerId,
      actorUserId: actor?.id,
      customerId: updatedPayment.customerId,
      invoiceId: updatedPayment.invoiceId,
      type: 'payment_recorded',
      title: `Payment marked ${dto.status}`,
      body: `Payment of $${Number(updatedPayment.amount).toLocaleString('en-US')} changed from ${previousStatus} to ${dto.status}${dto.reason?.trim() ? ` (${dto.reason.trim()})` : ''}.`,
      metadata: {
        paymentId: updatedPayment.id,
        previousStatus,
        newStatus: dto.status,
        reason: dto.reason?.trim() || null,
      },
    });

    return updatedPayment;
  }

  private async resolveVisibility(actor: AuthUser): Promise<PaymentVisibility | null> {
    if (actor.role === Role.ADMIN) {
      return null;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      return { ownedDealerIds: dealers.map((dealer) => dealer.id) };
    }

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });
      if (!broker) {
        return { accountIds: [] };
      }

      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: broker.dealerId,
          status: 'active',
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
          ],
          canViewPayments: true,
          OR: [{ brokerId: broker.id }, { brokerId: null, customerId: null }],
        },
        select: { auctionAccountId: true },
      });

      return { accountIds: Array.from(new Set(grants.map((grant) => grant.auctionAccountId))) };
    }

    const customer = await this.prisma.customer.findUnique({
      where: { userId: actor.id },
      select: { id: true, dealerId: true },
    });
    if (!customer) {
      return { accountIds: [] };
    }

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        dealerId: customer.dealerId,
        status: 'active',
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
        ],
        canViewPayments: true,
        OR: [{ customerId: customer.id }, { brokerId: null, customerId: null }],
      },
      select: { auctionAccountId: true },
    });

    return { accountIds: Array.from(new Set(grants.map((grant) => grant.auctionAccountId))) };
  }

  private isPaymentVisible(payment: PaymentListItem, accountIds: string[]) {
    if (!accountIds.length) {
      return false;
    }

    return Boolean(
      (payment.invoice.auctionAccountId && accountIds.includes(payment.invoice.auctionAccountId)) ||
      (payment.invoice.vehicle?.auctionAccountId &&
        accountIds.includes(payment.invoice.vehicle.auctionAccountId)),
    );
  }

  private async reconcileInvoiceStatus(
    invoiceId: string,
    invoiceTotal: Prisma.Decimal,
    currentStatus: string,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
    options?: {
      allowReopenPaid?: boolean;
      dueAt?: Date | null;
      existingPaidAt?: Date | null;
    },
  ): Promise<void> {
    if (currentStatus === 'cancelled') {
      return;
    }

    if (currentStatus === 'paid' && !options?.allowReopenPaid) {
      return;
    }

    const result = await tx.payment.aggregate({
      where: { invoiceId, status: 'posted' },
      _sum: { amount: true },
    });

    const postedTotal = result._sum.amount ?? new Prisma.Decimal(0);

    if (postedTotal.gte(invoiceTotal)) {
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { status: 'paid', paidAt: options?.existingPaidAt ?? new Date() },
      });
    } else if (postedTotal.gt(0)) {
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { status: 'partially_paid', paidAt: null },
      });
    } else if (options?.allowReopenPaid) {
      const reopenedStatus = options.dueAt && options.dueAt < new Date() ? 'overdue' : 'issued';
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { status: reopenedStatus, paidAt: null },
      });
    }
  }
}
