import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Reflector } from '@nestjs/core';

import { PrismaService } from '../../database/prisma.service';
import { AccessAction, AccessResource } from '../access/access-resource.enum';
import { ACCESS_CONTROL_KEY, AccessControlMetadata } from '../decorators/access-control.decorator';

interface RbacRequest {
  method: string;
  originalUrl?: string;
  path?: string;
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: Record<string, unknown>;
}

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const meta = this.reflector.getAllAndOverride<AccessControlMetadata>(ACCESS_CONTROL_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!meta) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      method: string;
      params: Record<string, string>;
      body: Record<string, string>;
      query: Record<string, string>;
      user: { id: string; role: Role };
    }>();

    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    if (user.role === Role.admin) {
      return true;
    }

    if (
      user.role === Role.customer &&
      meta.action === 'write' &&
      !(
        (meta.resource === AccessResource.BID && request.method === 'POST' && !request.params.id) ||
        (meta.resource === AccessResource.VEHICLE &&
          request.method === 'POST' &&
          typeof request.body.lotInput === 'string')
      )
    ) {
      throw new ForbiddenException('Customers have read-only access');
    }

    const dealerIds = await this.resolveDealerIds(user.id, user.role);

    switch (meta.resource) {
      case AccessResource.ANALYTICS:
        return this.checkAnalyticsAccess(user.role, dealerIds, request.query);
      case AccessResource.DEALER:
        return this.checkDealerAccess(user, dealerIds, meta.action, request);
      case AccessResource.BROKER:
        return this.checkBrokerAccess(user, dealerIds, meta.action, request);
      case AccessResource.CUSTOMER:
        return this.checkCustomerAccess(user, dealerIds, meta.action, request);
      case AccessResource.VEHICLE:
        return this.checkVehicleAccess(user, dealerIds, meta.action, request);
      case AccessResource.BID:
        return this.checkBidAccess(user, dealerIds, meta.action, request);
      case AccessResource.PURCHASE:
        return this.checkPurchaseAccess(user, dealerIds, meta.action, request);
      case AccessResource.INVOICE:
        return this.checkInvoiceAccess(user, dealerIds, meta.action, request);
      case AccessResource.PAYMENT:
        return this.checkPaymentAccess(user, dealerIds, meta.action, request);
      case AccessResource.AUCTION_ACCOUNT:
        return this.checkAuctionAccountAccess(user, dealerIds, meta.action, request);
      case AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT:
        return this.checkAuctionAccountAccessGrantAccess(user, dealerIds, meta.action, request);
      case AccessResource.CUSTOMER_POLICY:
        return this.checkCustomerPolicyAccess(user, dealerIds, meta.action, request);
      case AccessResource.ACTIVITY:
        return this.checkActivityAccess(user, dealerIds, meta.action, request);
      case AccessResource.LIVE_LANE:
        return this.checkLiveLaneAccess(user, dealerIds, meta.action, request);
      default:
        return false;
    }
  }

  private async resolveDealerIds(userId: string, role: Role): Promise<string[]> {
    if (role === Role.dealer) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: userId, deletedAt: null },
        select: { id: true },
      });
      return dealers.map((d) => d.id);
    }

    if (role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId, deletedAt: null },
        select: { dealerId: true },
      });
      return broker ? [broker.dealerId] : [];
    }

    if (role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId, deletedAt: null },
        select: { dealerId: true },
      });
      return customer ? [customer.dealerId] : [];
    }

    return [];
  }

  private checkAnalyticsAccess(
    role: Role,
    dealerIds: string[],
    query: Record<string, string>,
  ): boolean {
    if (role === Role.dealer && query.dealerId && !dealerIds.includes(query.dealerId)) {
      throw new ForbiddenException('Dealer can only access own analytics');
    }

    if (
      (role === Role.broker || role === Role.customer) &&
      query.dealerId &&
      !dealerIds.includes(query.dealerId)
    ) {
      throw new ForbiddenException('Access outside assigned dealer is not allowed');
    }

    return true;
  }

  private async checkDealerAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    if (user.role !== Role.dealer && user.role !== Role.broker && user.role !== Role.customer) {
      return false;
    }

    const dealerId = this.getPathResourceId(request);

    if (!dealerId) {
      if (action === 'write') {
        throw new ForbiddenException('Only admins can create dealer records');
      }

      if (user.role === Role.dealer) {
        this.mergeRequestQuery(request, { ownerId: user.id });
        return true;
      }

      throw new ForbiddenException('Dealer listings are only available to admins');
    }

    if (!dealerIds.includes(dealerId)) {
      throw new ForbiddenException('Access outside assigned dealer is not allowed');
    }

    if (user.role !== Role.dealer && action === 'write') {
      throw new ForbiddenException('Read-only access for this role on dealer resources');
    }

    return true;
  }

  private async checkBrokerAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    if (user.role === Role.dealer) {
      const brokerId = this.getPathResourceId(request);

      if (!brokerId) {
        return true;
      }

      const broker = await this.prisma.broker.findUnique({
        where: { id: brokerId, deletedAt: null },
        select: { dealerId: true },
      });

      if (!broker || !dealerIds.includes(broker.dealerId)) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }

      return true;
    }

    if (user.role === Role.broker) {
      if (action === 'write') {
        throw new ForbiddenException('Broker write access is not allowed on broker resources');
      }

      const profile = await this.prisma.broker.findUnique({
        where: { userId: user.id, deletedAt: null },
        select: { id: true, dealerId: true },
      });

      if (!profile) throw new ForbiddenException('Broker profile not found');

      if (request.params.id && request.params.id !== profile.id) {
        throw new ForbiddenException('Broker can access only own assigned data');
      }

      this.mergeRequestQuery(request, { dealerId: profile.dealerId });

      return true;
    }

    if (user.role === Role.customer) {
      if (action === 'write') throw new ForbiddenException('Customer read-only access');

      const assignedDealerId = dealerIds[0];

      if (!assignedDealerId) {
        throw new ForbiddenException('Assigned dealer scope not found');
      }

      if (request.params.id) {
        const broker = await this.prisma.broker.findUnique({
          where: { id: request.params.id, deletedAt: null },
          select: { dealerId: true },
        });

        if (!broker || broker.dealerId !== assignedDealerId) {
          throw new ForbiddenException('Access outside assigned dealer is not allowed');
        }
      }

      this.mergeRequestQuery(request, { dealerId: assignedDealerId });

      return true;
    }

    return false;
  }

  private async checkCustomerAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    if (user.role === Role.customer) {
      if (action === 'write') throw new ForbiddenException('Customer read-only access');

      const profile = await this.prisma.customer.findUnique({
        where: { userId: user.id, deletedAt: null },
        select: { id: true, dealerId: true },
      });

      if (!profile) throw new ForbiddenException('Customer profile not found');

      if (request.params.id && request.params.id !== profile.id) {
        throw new ForbiddenException('Customer can only access own data');
      }

      this.mergeRequestQuery(request, { dealerId: profile.dealerId });

      return true;
    }

    if (user.role === Role.dealer) {
      if (action === 'write') {
        throw new ForbiddenException(
          'Dealers cannot create customers directly. Brokers create customer accounts.',
        );
      }
    }

    if (user.role === Role.dealer || user.role === Role.broker) {
      const customerId = this.getPathResourceId(request);

      if (!customerId) {
        return true;
      }

      const customer = await this.prisma.customer.findUnique({
        where: { id: customerId, deletedAt: null },
        select: { dealerId: true },
      });

      if (!customer || !dealerIds.includes(customer.dealerId)) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }

      return true;
    }

    return false;
  }

  private async checkVehicleAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    const vehicleId = this.getPathResourceId(request);

    if (
      user.role === Role.customer &&
      action === 'write' &&
      !(request.method === 'POST' && typeof request.body?.lotInput === 'string')
    ) {
      throw new ForbiddenException('Customer read-only access');
    }

    if (user.role === Role.broker) {
      const brokerId = await this.resolveBrokerProfileId(user.id);
      const requestedBrokerId = this.firstString(request.query?.brokerId, request.body?.brokerId);

      if (requestedBrokerId && requestedBrokerId !== brokerId) {
        throw new ForbiddenException('Broker can only access assigned vehicles');
      }

      this.mergeRequestQuery(request, { brokerId });

      if (action === 'write') {
        this.mergeRequestBody(request, { brokerId });
      }

      if (vehicleId) {
        const vehicle = await this.prisma.vehicle.findUnique({
          where: { id: vehicleId, deletedAt: null },
          select: { dealerId: true, brokerId: true },
        });

        if (!vehicle || !dealerIds.includes(vehicle.dealerId) || vehicle.brokerId !== brokerId) {
          throw new ForbiddenException('Broker can only access assigned vehicles');
        }
      }
    }

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);
      const requestedCustomerId = this.firstString(
        request.query?.customerId,
        request.body?.customerId,
      );

      if (requestedCustomerId && requestedCustomerId !== customerId) {
        throw new ForbiddenException('Customer can only access assigned vehicles');
      }

      this.mergeRequestQuery(request, { customerId });

      if (vehicleId) {
        const vehicle = await this.prisma.vehicle.findUnique({
          where: { id: vehicleId, deletedAt: null },
          select: { dealerId: true, customerId: true },
        });

        if (
          !vehicle ||
          !dealerIds.includes(vehicle.dealerId) ||
          vehicle.customerId !== customerId
        ) {
          throw new ForbiddenException('Customer can only access assigned vehicles');
        }
      }
    }

    const dealerId = this.firstString(request.body?.dealerId, request.query?.dealerId);
    if (dealerId && dealerIds.length > 0 && !dealerIds.includes(dealerId)) {
      throw new ForbiddenException('Access outside assigned dealer is not allowed');
    }

    if (user.role === Role.dealer && vehicleId) {
      const vehicle = await this.prisma.vehicle.findUnique({
        where: { id: vehicleId, deletedAt: null },
        select: { dealerId: true },
      });

      if (!vehicle || !dealerIds.includes(vehicle.dealerId)) {
        throw new ForbiddenException('Access outside owned dealer is not allowed');
      }
    }

    return true;
  }

  private async checkBidAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    const bidId = this.getPathResourceId(request);

    if (
      user.role === Role.customer &&
      action === 'write' &&
      !(request.method === 'POST' && !bidId)
    ) {
      throw new ForbiddenException('Customer read-only access');
    }

    const dealerId = this.firstString(request.query.dealerId);
    if (dealerId && dealerIds.length > 0 && !dealerIds.includes(dealerId)) {
      throw new ForbiddenException('Access outside assigned dealer is not allowed');
    }

    if (user.role === Role.broker) {
      const brokerId = await this.resolveBrokerProfileId(user.id);
      const requestedBrokerId = this.firstString(request.query?.brokerId, request.body?.brokerId);

      if (requestedBrokerId && requestedBrokerId !== brokerId) {
        throw new ForbiddenException('Broker can only access assigned bid data');
      }

      this.mergeRequestQuery(request, { brokerId });

      if (action === 'write') {
        this.mergeRequestBody(request, { brokerId });
      }

      if (bidId) {
        const bid = await this.prisma.bid.findUnique({
          where: { id: bidId },
          select: {
            brokerId: true,
            vehicle: {
              select: {
                dealerId: true,
              },
            },
          },
        });

        if (!bid || !dealerIds.includes(bid.vehicle.dealerId) || bid.brokerId !== brokerId) {
          throw new ForbiddenException('Broker can only access assigned bid data');
        }
      }
    }

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);
      const requestedCustomerId = this.firstString(
        request.query?.customerId,
        request.body?.customerId,
      );

      if (requestedCustomerId && requestedCustomerId !== customerId) {
        throw new ForbiddenException('Customer can only access assigned bid data');
      }

      this.mergeRequestQuery(request, { customerId });

      if (action === 'write' && request.method === 'POST') {
        this.mergeRequestBody(request, { customerId });
      }

      if (bidId) {
        const bid = await this.prisma.bid.findUnique({
          where: { id: bidId },
          select: {
            customerId: true,
            vehicle: {
              select: {
                dealerId: true,
              },
            },
          },
        });

        if (!bid || !dealerIds.includes(bid.vehicle.dealerId) || bid.customerId !== customerId) {
          throw new ForbiddenException('Customer can only access assigned bid data');
        }
      }
    }

    if (user.role === Role.dealer && bidId) {
      const bid = await this.prisma.bid.findUnique({
        where: { id: bidId },
        select: {
          vehicle: {
            select: {
              dealerId: true,
            },
          },
        },
      });

      if (!bid || !dealerIds.includes(bid.vehicle.dealerId)) {
        throw new ForbiddenException('Access outside owned dealer is not allowed');
      }
    }

    return true;
  }

  private async checkPurchaseAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    const purchaseId = this.getPathResourceId(request);

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);
      const requestedCustomerId = this.firstString(
        request.query?.customerId,
        request.body?.customerId,
      );

      if (requestedCustomerId && requestedCustomerId !== customerId) {
        throw new ForbiddenException('Customer can only access own purchases');
      }

      this.mergeRequestQuery(request, { customerId });

      if (purchaseId) {
        const purchase = await this.prisma.purchase.findUnique({
          where: { id: purchaseId },
          select: { dealerId: true, customerId: true },
        });

        if (
          !purchase ||
          !dealerIds.includes(purchase.dealerId) ||
          purchase.customerId !== customerId
        ) {
          throw new ForbiddenException('Customer can only access own purchases');
        }
      }
    }

    const dealerId = this.firstString(request.body?.dealerId, request.query?.dealerId);
    if (dealerId && dealerIds.length > 0 && !dealerIds.includes(dealerId)) {
      throw new ForbiddenException('Access outside assigned dealer is not allowed');
    }

    if ((user.role === Role.dealer || user.role === Role.broker) && purchaseId) {
      const purchase = await this.prisma.purchase.findUnique({
        where: { id: purchaseId },
        select: { dealerId: true },
      });

      if (!purchase || !dealerIds.includes(purchase.dealerId)) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }
    }

    return true;
  }

  private async checkAuctionAccountAccess(
    user: { role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    if (request.body?.accountId && Object.prototype.hasOwnProperty.call(request.body, 'dealerId')) {
      delete request.body.dealerId;
    }

    const accountId = this.getPathResourceId(request);

    if (user.role === Role.customer && action === 'write') {
      throw new ForbiddenException('Customer read-only access');
    }

    const dealerId = this.firstString(request.body?.dealerId, request.query?.dealerId);
    if (dealerId && dealerIds.length > 0 && !dealerIds.includes(dealerId)) {
      throw new ForbiddenException('Access outside assigned dealer is not allowed');
    }

    if (accountId) {
      const account = await this.prisma.auctionAccount.findUnique({
        where: { id: accountId, deletedAt: null },
        select: { dealerId: true },
      });

      if (!account || (dealerIds.length > 0 && !dealerIds.includes(account.dealerId))) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }
    }

    return true;
  }

  private async checkAuctionAccountAccessGrantAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    // Support both nested (/auction-accounts/:id/access-grants/:grantId) and
    // standalone (/auction-account-access-grants/:id) grant routes.
    const rawPath = String(request.originalUrl ?? request.path ?? '');
    const isNestedRoute =
      Boolean(request.params?.grantId) || rawPath.includes('/auction-accounts/');
    const accountId = isNestedRoute ? (request.params?.id ?? null) : null;
    const grantId = isNestedRoute
      ? (request.params?.grantId ?? null)
      : (request.params?.id ?? null);

    if (user.role === Role.customer && action === 'write') {
      throw new ForbiddenException('Customer read-only access');
    }

    if (user.role === Role.broker && action === 'write') {
      throw new ForbiddenException('Broker read-only access for account grants');
    }

    if (user.role === Role.broker) {
      const brokerId = await this.resolveBrokerProfileId(user.id);
      const requestedBrokerId = this.firstString(request.query?.brokerId, request.body?.brokerId);

      if (requestedBrokerId && requestedBrokerId !== brokerId) {
        throw new ForbiddenException('Broker can only access own account grants');
      }

      this.mergeRequestQuery(request, { brokerId });
    }

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);
      const requestedCustomerId = this.firstString(
        request.query?.customerId,
        request.body?.customerId,
      );

      if (requestedCustomerId && requestedCustomerId !== customerId) {
        throw new ForbiddenException('Customer can only access own account grants');
      }

      this.mergeRequestQuery(request, { customerId });
    }

    // Validate the parent auction account belongs to the dealer
    if (accountId) {
      const account = await this.prisma.auctionAccount.findUnique({
        where: { id: accountId, deletedAt: null },
        select: { dealerId: true },
      });

      if (!account || (dealerIds.length > 0 && !dealerIds.includes(account.dealerId))) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }
    }

    if (grantId) {
      const grant = await this.prisma.auctionAccountAccessGrant.findUnique({
        where: { id: grantId },
        select: { dealerId: true, brokerId: true, customerId: true },
      });

      if (!grant || !dealerIds.includes(grant.dealerId)) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }

      if (user.role === Role.broker) {
        const brokerId = await this.resolveBrokerProfileId(user.id);
        if (grant.brokerId !== brokerId) {
          throw new ForbiddenException('Broker can only access own account grants');
        }
      }

      if (user.role === Role.customer) {
        const customerId = await this.resolveCustomerProfileId(user.id);
        if (grant.customerId !== customerId) {
          throw new ForbiddenException('Customer can only access own account grants');
        }
      }
    }

    return true;
  }

  private async checkCustomerPolicyAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    // UpsertCustomerPolicyDto does not declare dealerId; remove injected field on writes
    // so ValidationPipe(forbidNonWhitelisted: true) does not reject valid dealer/broker calls.
    if (
      action === 'write' &&
      request.body &&
      Object.prototype.hasOwnProperty.call(request.body, 'dealerId')
    ) {
      delete request.body.dealerId;
    }

    const policyId = this.getPathResourceId(request);

    if (user.role === Role.customer && action === 'write') {
      throw new ForbiddenException('Customers have read-only access');
    }

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);
      const requestedCustomerId = this.firstString(
        request.query?.customerId,
        request.body?.customerId,
      );

      if (requestedCustomerId && requestedCustomerId !== customerId) {
        throw new ForbiddenException('Customer can only access own policy');
      }

      this.mergeRequestQuery(request, { customerId });
      this.mergeRequestBody(request, { customerId });
    }

    if (policyId) {
      const policy = await this.prisma.customerAccountPolicy.findUnique({
        where: { id: policyId },
        select: { dealerId: true, customerId: true },
      });

      if (!policy || !dealerIds.includes(policy.dealerId)) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }

      if (user.role === Role.customer) {
        const customerId = await this.resolveCustomerProfileId(user.id);
        if (policy.customerId !== customerId) {
          throw new ForbiddenException('Customer can only access own policy');
        }
      }
    }

    return true;
  }

  private async checkInvoiceAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    const invoiceId = this.getPathResourceId(request);

    if (user.role === Role.customer && action === 'write') {
      throw new ForbiddenException('Customer read-only access');
    }

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);
      const requestedCustomerId = this.firstString(
        request.query?.customerId,
        request.body?.customerId,
      );

      if (requestedCustomerId && requestedCustomerId !== customerId) {
        throw new ForbiddenException('Customer can only access own invoices');
      }

      this.mergeRequestQuery(request, { customerId });
    }

    const dealerId = this.firstString(request.body?.dealerId, request.query?.dealerId);
    if (dealerId && dealerIds.length > 0 && !dealerIds.includes(dealerId)) {
      throw new ForbiddenException('Access outside assigned dealer is not allowed');
    }

    if (invoiceId) {
      const invoice = await this.prisma.invoice.findUnique({
        where: { id: invoiceId },
        select: { dealerId: true, customerId: true },
      });

      if (!invoice || !dealerIds.includes(invoice.dealerId)) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }

      if (user.role === Role.customer) {
        const customerId = await this.resolveCustomerProfileId(user.id);
        if (invoice.customerId !== customerId) {
          throw new ForbiddenException('Customer can only access own invoices');
        }
      }
    }

    return true;
  }

  private async checkPaymentAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    const paymentId = this.getPathResourceId(request);

    if (user.role === Role.customer && action === 'write') {
      throw new ForbiddenException('Customer read-only access');
    }

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);
      const requestedCustomerId = this.firstString(
        request.query?.customerId,
        request.body?.customerId,
      );

      if (requestedCustomerId && requestedCustomerId !== customerId) {
        throw new ForbiddenException('Customer can only access own payments');
      }

      this.mergeRequestQuery(request, { customerId });
    }

    const dealerId = this.firstString(request.body?.dealerId, request.query?.dealerId);
    if (dealerId && dealerIds.length > 0 && !dealerIds.includes(dealerId)) {
      throw new ForbiddenException('Access outside assigned dealer is not allowed');
    }

    if (paymentId) {
      const payment = await this.prisma.payment.findUnique({
        where: { id: paymentId },
        select: { dealerId: true, customerId: true },
      });

      if (!payment || !dealerIds.includes(payment.dealerId)) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }

      if (user.role === Role.customer) {
        const customerId = await this.resolveCustomerProfileId(user.id);
        if (payment.customerId !== customerId) {
          throw new ForbiddenException('Customer can only access own payments');
        }
      }
    }

    return true;
  }

  private async checkLiveLaneAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);

      // Customers need an active grant with canViewLiveBids to access live lanes
      const now = new Date();
      const grant = await this.prisma.auctionAccountAccessGrant.findFirst({
        where: {
          customerId,
          status: 'active',
          canViewLiveBids: true,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ],
        },
        select: { id: true },
      });

      if (!grant) {
        throw new ForbiddenException('No active grant with live bidding access');
      }

      this.mergeRequestQuery(request, { customerId });
      return true;
    }

    return true;
  }

  private async checkActivityAccess(
    user: { id: string; role: Role },
    dealerIds: string[],
    action: AccessAction,
    request: RbacRequest,
  ): Promise<boolean> {
    this.enforceDealerScope(user.role, dealerIds, request, action);

    if (action === 'write') {
      throw new ForbiddenException('Activity events are system-managed');
    }

    const activityId = this.getPathResourceId(request);

    if (user.role === Role.broker) {
      const brokerId = await this.resolveBrokerProfileId(user.id);
      this.mergeRequestQuery(request, { brokerId });

      if (activityId) {
        const activity = await this.prisma.activityEvent.findUnique({ where: { id: activityId } });
        if (
          !activity ||
          !activity.dealerId ||
          !dealerIds.includes(activity.dealerId) ||
          activity.brokerId !== brokerId
        ) {
          throw new ForbiddenException('Broker can only access own activity');
        }
      }

      return true;
    }

    if (user.role === Role.customer) {
      const customerId = await this.resolveCustomerProfileId(user.id);
      this.mergeRequestQuery(request, { customerId });

      if (activityId) {
        const activity = await this.prisma.activityEvent.findUnique({ where: { id: activityId } });
        if (
          !activity ||
          !activity.dealerId ||
          !dealerIds.includes(activity.dealerId) ||
          activity.customerId !== customerId
        ) {
          throw new ForbiddenException('Customer can only access own activity');
        }
      }

      return true;
    }

    if (activityId) {
      const activity = await this.prisma.activityEvent.findUnique({ where: { id: activityId } });
      if (!activity || !activity.dealerId || !dealerIds.includes(activity.dealerId)) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }
    }

    return true;
  }

  private getPathResourceId(request: RbacRequest): string | null {
    return request.params?.id ?? null;
  }

  private firstString(...values: unknown[]): string | undefined {
    for (const value of values) {
      if (typeof value === 'string') {
        return value;
      }
    }
    return undefined;
  }

  private async resolveBrokerProfileId(userId: string): Promise<string> {
    const broker = await this.prisma.broker.findUnique({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    if (!broker) {
      throw new ForbiddenException('Broker profile not found');
    }
    return broker.id;
  }

  private async resolveCustomerProfileId(userId: string): Promise<string> {
    const customer = await this.prisma.customer.findUnique({
      where: { userId, deletedAt: null },
      select: { id: true },
    });
    if (!customer) {
      throw new ForbiddenException('Customer profile not found');
    }
    return customer.id;
  }

  private mergeRequestQuery(request: RbacRequest, values: Record<string, unknown>): void {
    Object.assign(request.query ?? {}, values);
  }

  private mergeRequestBody(request: RbacRequest, values: Record<string, unknown>): void {
    request.body = {
      ...(request.body ?? {}),
      ...values,
    };
  }

  private enforceDealerScope(
    role: Role,
    dealerIds: string[],
    request: RbacRequest,
    action: AccessAction,
  ): void {
    const dealerIdFromRequest = this.firstString(request.body?.dealerId, request.query?.dealerId);
    const pathResourceId = this.getPathResourceId(request);

    if (role === Role.broker || role === Role.customer) {
      const assignedDealerId = dealerIds[0];
      if (!assignedDealerId) {
        throw new ForbiddenException('Assigned dealer scope not found');
      }

      if (dealerIdFromRequest && dealerIdFromRequest !== assignedDealerId) {
        throw new ForbiddenException('Access outside assigned dealer is not allowed');
      }

      // Enforce tenant scope on both read and write paths.
      this.mergeRequestQuery(request, { dealerId: assignedDealerId });
      this.mergeRequestBody(request, {
        dealerId: this.firstString(request.body?.dealerId, assignedDealerId),
      });

      return;
    }

    if (role === Role.dealer) {
      if (dealerIdFromRequest && !dealerIds.includes(dealerIdFromRequest)) {
        throw new ForbiddenException('Access outside owned dealer is not allowed');
      }

      if (!dealerIdFromRequest && pathResourceId) {
        return;
      }

      if (!dealerIdFromRequest && dealerIds.length === 1) {
        const ownedDealerId = dealerIds[0];

        this.mergeRequestQuery(request, { dealerId: ownedDealerId });

        if (action === 'write') {
          this.mergeRequestBody(request, { dealerId: ownedDealerId });
        }

        return;
      }

      if (!dealerIdFromRequest && dealerIds.length > 1) {
        throw new ForbiddenException('Specify dealerId to access data across owned dealers');
      }
    }
  }
}
