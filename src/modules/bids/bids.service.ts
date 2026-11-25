import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { Bid, BidSource, BidStatus, Prisma, Role } from '@prisma/client';

import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../database/prisma.service';
import { AccessResolutionService } from '../access-resolution/access-resolution.service';
import { ActivityService } from '../activity/activity.service';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { LiveBiddingGateway } from '../live-bidding/live-bidding.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { QueueService } from '../queue/queue.service';

import { ApproveBidDto } from './dto/approve-bid.dto';
import { CreateBidDto } from './dto/create-bid.dto';
import { BidQueryDto } from './dto/bid-query.dto';
import { UpdateBidStatusDto } from './dto/update-bid-status.dto';

type BidVehicleSummary = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
};

type BidActorSummary = {
  id: string;
  name: string;
};

type BidDealerSummary = {
  id: string;
  name: string;
};

type BidSubmittedBySummary = {
  id: string;
  name: string;
  email: string;
};

export interface BidWithHistory extends Bid {
  bidHistory: Pick<Bid, 'id' | 'amount' | 'status' | 'createdAt'>[];
  submittedBy: BidSubmittedBySummary | null;
}

export interface BidListItem extends Bid {
  source: BidSource;
  auctionAccountId: string | null;
  accessGrantId: string | null;
  enteredByUserId: string | null;
  requestedAmount: Prisma.Decimal | null;
  approvedAmount: Prisma.Decimal | null;
  maxAllowedAmount: Prisma.Decimal | null;
  rejectedReason: string | null;
  vehicle: BidVehicleSummary;
  dealer: BidDealerSummary | null;
  broker: BidActorSummary | null;
  customer: BidActorSummary | null;
  submittedBy: BidSubmittedBySummary | null;
}

@Injectable()
export class BidsService {
  private readonly logger = new Logger(BidsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accessResolutionService: AccessResolutionService,
    private readonly activityService: ActivityService,
    private readonly notificationsService: NotificationsService,
    private readonly liveBiddingGateway: LiveBiddingGateway,
    @Optional()
    @Inject(forwardRef(() => QueueService))
    private readonly queueService?: QueueService,
  ) {}

  private isGrantActive(grant: {
    status: string;
    startsAt: Date | null;
    endsAt: Date | null;
  }): boolean {
    const now = new Date();

    return (
      grant.status === 'active' &&
      (!grant.startsAt || grant.startsAt <= now) &&
      (!grant.endsAt || grant.endsAt > now)
    );
  }

  private pickApplicableGrant(
    grants: Array<{
      id: string;
      brokerId: string | null;
      customerId: string | null;
      canPlacePreBids: boolean;
      canPlaceLiveBids: boolean;
      status: string;
      startsAt: Date | null;
      endsAt: Date | null;
    }>,
    brokerId: string,
    customerId: string,
  ) {
    const activeGrants = grants.filter((grant) => this.isGrantActive(grant));

    return (
      activeGrants.find((grant) => grant.customerId === customerId) ??
      activeGrants.find((grant) => grant.brokerId === brokerId) ??
      activeGrants.find((grant) => grant.brokerId === null && grant.customerId === null) ??
      null
    );
  }

  private async resolveActorScope(
    actor: AuthUser,
    requestedDealerId?: string,
    requestedBrokerId?: string,
    requestedCustomerId?: string,
  ) {
    if (actor.role === Role.admin) {
      return null;
    }

    if (actor.role === Role.dealer) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });
      const dealerIds = dealers.map((dealer) => dealer.id);

      if (dealerIds.length === 0 || (requestedDealerId && !dealerIds.includes(requestedDealerId))) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        dealerIds,
      };
    }

    if (actor.role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (
        !broker ||
        (requestedDealerId && broker.dealerId !== requestedDealerId) ||
        (requestedBrokerId && broker.id !== requestedBrokerId)
      ) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        dealerIds: [broker.dealerId],
        brokerId: broker.id,
      };
    }

    if (actor.role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (
        !customer ||
        (requestedDealerId && customer.dealerId !== requestedDealerId) ||
        (requestedCustomerId && customer.id !== requestedCustomerId)
      ) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        dealerIds: [customer.dealerId],
        customerId: customer.id,
      };
    }

    return { hasAccess: false };
  }

  private async resolvePlacementContext(
    dto: CreateBidDto,
    actor?: AuthUser,
  ): Promise<{ brokerId: string | undefined; customerId: string | undefined }> {
    let brokerId = dto.brokerId;
    let customerId = dto.customerId;

    if (!actor) {
      return { brokerId, customerId };
    }

    if (actor.role === Role.broker) {
      const brokerProfile = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });

      if (!brokerProfile) {
        throw new ForbiddenException('Broker profile not found');
      }

      if (brokerId && brokerId !== brokerProfile.id) {
        throw new ForbiddenException('Broker users can only place bids as themselves');
      }

      brokerId = brokerProfile.id;
    }

    if (actor.role === Role.customer) {
      const customerProfile = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });

      if (!customerProfile) {
        throw new ForbiddenException('Customer profile not found');
      }

      if (customerId && customerId !== customerProfile.id) {
        throw new ForbiddenException('Customer users can only request bids for themselves');
      }

      customerId = customerProfile.id;
    }

    return { brokerId, customerId };
  }

  private async loadSubmittedByUsers(
    userIds: Array<string | null | undefined>,
  ): Promise<Map<string, BidSubmittedBySummary>> {
    const ids = Array.from(new Set(userIds.filter((value): value is string => Boolean(value))));

    if (ids.length === 0) {
      return new Map();
    }

    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, email: true },
    });

    return new Map(users.map((user) => [user.id, user] as const));
  }

  async create(dto: CreateBidDto, actor?: AuthUser): Promise<BidWithHistory> {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId } });

    if (!vehicle) {
      throw new BadRequestException('Vehicle does not exist');
    }

    const placement = await this.resolvePlacementContext(dto, actor);

    if (!placement.brokerId) {
      throw new BadRequestException('Broker is required to place a bid');
    }

    const customerId = placement.customerId ?? vehicle.customerId;
    const [broker, customer] = await Promise.all([
      this.prisma.broker.findUnique({ where: { id: placement.brokerId } }),
      this.prisma.customer.findUnique({ where: { id: customerId } }),
    ]);

    if (!broker) {
      throw new BadRequestException('Broker does not exist');
    }

    if (!customer) {
      throw new BadRequestException('Customer does not exist');
    }

    if (vehicle.dealerId !== broker.dealerId || vehicle.dealerId !== customer.dealerId) {
      throw new BadRequestException('Vehicle, broker, and customer must belong to the same dealer');
    }

    // Validate access grant for the auction account
    let resolvedAccessGrantId: string | undefined;
    if (vehicle.auctionAccountId) {
      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          auctionAccountId: vehicle.auctionAccountId,
          OR: [
            { brokerId: broker.id },
            { customerId: customer.id },
            { brokerId: null, customerId: null },
          ],
        },
        select: {
          id: true,
          brokerId: true,
          customerId: true,
          canPlacePreBids: true,
          canPlaceLiveBids: true,
          status: true,
          startsAt: true,
          endsAt: true,
        },
      });

      const grant = this.pickApplicableGrant(grants, broker.id, customer.id);

      if (!grant) {
        throw new BadRequestException('No active access grant exists for this auction account');
      }

      const bidSource = dto.source ?? BidSource.desk;
      if (bidSource === BidSource.live_lane && !grant.canPlaceLiveBids) {
        throw new BadRequestException(
          'The access grant does not permit live bidding on this account',
        );
      }

      if (bidSource !== BidSource.live_lane && !grant.canPlacePreBids) {
        throw new BadRequestException(
          'The access grant does not permit pre-bidding on this account',
        );
      }

      resolvedAccessGrantId = grant.id;
    }

    const customerPolicy = await this.prisma.customerAccountPolicy.findUnique({
      where: { customerId },
      select: {
        maxBidAmount: true,
        allowPreBidding: true,
        allowLiveBidding: true,
        requireBrokerApproval: true,
        maxActiveVehicles: true,
        maxDailyBids: true,
      },
    });

    const bidSource = dto.source ?? BidSource.desk;
    const requiresBrokerApproval =
      actor?.role === Role.customer && customerPolicy?.requireBrokerApproval !== false;

    if (customerPolicy && !customerPolicy.allowPreBidding && bidSource !== BidSource.live_lane) {
      throw new BadRequestException('This customer is not allowed to place pre-bids');
    }

    if (customerPolicy && !customerPolicy.allowLiveBidding && bidSource === BidSource.live_lane) {
      throw new BadRequestException('This customer is not allowed to place live bids');
    }

    if (customerPolicy?.maxBidAmount && Number(dto.amount) > Number(customerPolicy.maxBidAmount)) {
      throw new BadRequestException('Bid exceeds the configured customer bid limit');
    }

    if (
      customerPolicy?.maxActiveVehicles !== null &&
      customerPolicy?.maxActiveVehicles !== undefined
    ) {
      const activeVehicles = await this.prisma.bid.findMany({
        where: {
          customerId,
          vehicleId: { not: dto.vehicleId },
          status: { in: [BidStatus.pending, BidStatus.submitted] },
        },
        select: { vehicleId: true },
        distinct: ['vehicleId'],
      });

      if (activeVehicles.length >= customerPolicy.maxActiveVehicles) {
        throw new BadRequestException(
          `Customer has reached the maximum number of active vehicles (${customerPolicy.maxActiveVehicles})`,
        );
      }
    }

    if (customerPolicy?.maxDailyBids !== null && customerPolicy?.maxDailyBids !== undefined) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const todayBidCount = await this.prisma.bid.count({
        where: {
          customerId,
          createdAt: { gte: startOfDay },
        },
      });

      if (todayBidCount >= customerPolicy.maxDailyBids) {
        throw new BadRequestException(
          `Customer has reached the maximum number of bids allowed per day (${customerPolicy.maxDailyBids})`,
        );
      }
    }

    const bid = await this.prisma.bid.create({
      data: {
        amount: new Prisma.Decimal(dto.amount),
        vehicleId: dto.vehicleId,
        brokerId: placement.brokerId,
        customerId,
        status: requiresBrokerApproval ? BidStatus.pending : (dto.status ?? BidStatus.pending),
        source: bidSource,
        auctionAccountId: vehicle.auctionAccountId,
        accessGrantId: resolvedAccessGrantId,
        enteredByUserId: actor?.id,
        requestedAmount: new Prisma.Decimal(dto.amount),
        approvedAmount: requiresBrokerApproval ? null : new Prisma.Decimal(dto.amount),
        maxAllowedAmount: customerPolicy?.maxBidAmount ?? null,
      },
    });

    await this.activityService.record({
      dealerId: vehicle.dealerId,
      actorUserId: actor?.id,
      auctionAccountId: bid.auctionAccountId ?? undefined,
      brokerId: bid.brokerId,
      customerId: bid.customerId,
      vehicleId: bid.vehicleId,
      bidId: bid.id,
      type: actor?.role === Role.customer ? 'bid_requested' : 'bid_submitted',
      title: requiresBrokerApproval
        ? 'Customer bid awaiting broker approval'
        : actor?.role === Role.customer
          ? 'Customer bid requested'
          : 'Bid created',
      body: requiresBrokerApproval
        ? `Customer requested $${Number(dto.amount).toLocaleString('en-US')} on lot ${vehicle.lotNumber}; broker approval is required before submission.`
        : `Bid of $${Number(dto.amount).toLocaleString('en-US')} placed on lot ${vehicle.lotNumber}.`,
      metadata: {
        status: bid.status,
        source: bidSource,
        lotNumber: vehicle.lotNumber,
        requiresBrokerApproval,
      },
    });

    await this.notificationsService.createBidStatusAlertForBrokerId({
      brokerId: bid.brokerId,
      vehicleId: vehicle.id,
      bidId: bid.id,
      lotNumber: vehicle.lotNumber,
      amount: Number(dto.amount),
      status: bid.status,
      source: 'desk',
    });

    if (requiresBrokerApproval) {
      await this.notificationsService.createAlert({
        userId: broker.userId,
        type: 'bid_approval_requested',
        title: `Approval needed for Lot ${vehicle.lotNumber}`,
        body: `A customer requested a $${Number(dto.amount).toLocaleString('en-US')} bid. Review it before submitting to Copart.`,
        data: {
          route: '/bids',
          bidId: bid.id,
          vehicleId: vehicle.id,
          lotNumber: vehicle.lotNumber,
        },
      });
    }

    this.liveBiddingGateway.emitBidUpdate(vehicle.dealerId, bid.brokerId, {
      bidId: bid.id,
      vehicleId: bid.vehicleId,
      amount: Number(bid.amount),
      brokerId: bid.brokerId,
      status: bid.status,
      createdAt: bid.createdAt.toISOString(),
    });

    return this.enrichWithHistory(bid);
  }

  async approveCustomerRequest(
    id: string,
    dto: ApproveBidDto,
    actor: AuthUser,
  ): Promise<BidWithHistory> {
    if (actor.role !== Role.admin && actor.role !== Role.broker) {
      throw new ForbiddenException(
        'Only an assigned broker or admin can review customer bid requests',
      );
    }

    const bid = await this.findOne(id, actor);

    if (actor.role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });

      if (!broker || bid.brokerId !== broker.id) {
        throw new ForbiddenException('This bid request is not assigned to your broker workspace');
      }
    }

    if (bid.status !== BidStatus.pending || bid.approvedAmount !== null) {
      throw new BadRequestException(
        'Only unreviewed customer bid requests can be approved or rejected',
      );
    }

    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: bid.vehicleId },
      select: { id: true, lotNumber: true, dealerId: true },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle does not exist');
    }

    const rejectionReason = dto.reason?.trim() || 'Rejected by broker review';
    const nextStatus = dto.approved ? BidStatus.submitted : BidStatus.cancelled;
    const updatedBid = await this.prisma.bid.update({
      where: {
        id: bid.id,
        ...(typeof bid.version === 'number' ? { version: bid.version } : {}),
      },
      data: {
        status: nextStatus,
        approvedAmount: dto.approved ? bid.amount : null,
        rejectedReason: dto.approved ? null : rejectionReason,
        version: { increment: 1 },
      },
    });

    let copartJobId: string | undefined;
    let copartDispatchError: string | undefined;

    if (dto.approved && this.queueService && updatedBid.auctionAccountId && vehicle.lotNumber) {
      try {
        const queued = await this.queueService.enqueueBid({
          accountId: updatedBid.auctionAccountId,
          vehicleId: vehicle.id,
          lotNumber: vehicle.lotNumber,
          amount: Number(updatedBid.amount),
          actor,
        });
        copartJobId = queued.jobId !== undefined ? String(queued.jobId) : undefined;
      } catch (error) {
        copartDispatchError =
          error instanceof Error ? error.message : 'Unable to dispatch bid to Copart queue';
        this.logger.warn(
          `Approved bid ${updatedBid.id} for lot ${vehicle.lotNumber} could not be enqueued: ${copartDispatchError}`,
        );
      }
    }

    await this.activityService.record({
      dealerId: vehicle.dealerId,
      actorUserId: actor.id,
      auctionAccountId: updatedBid.auctionAccountId ?? undefined,
      brokerId: updatedBid.brokerId,
      customerId: updatedBid.customerId,
      vehicleId: vehicle.id,
      bidId: updatedBid.id,
      type: 'bid_status_changed',
      title: dto.approved ? 'Customer bid approved by broker' : 'Customer bid rejected by broker',
      body: dto.approved
        ? copartJobId
          ? `Approved $${Number(updatedBid.amount).toLocaleString('en-US')} for lot ${vehicle.lotNumber} and queued Copart bid job ${copartJobId}.`
          : `Approved $${Number(updatedBid.amount).toLocaleString('en-US')} for lot ${vehicle.lotNumber}.`
        : `Rejected lot ${vehicle.lotNumber}: ${rejectionReason}`,
      metadata: {
        oldStatus: bid.status,
        newStatus: updatedBid.status,
        approvalDecision: dto.approved ? 'approved' : 'rejected',
        lotNumber: vehicle.lotNumber,
        ...(copartJobId ? { copartJobId } : {}),
        ...(copartDispatchError ? { copartDispatchError } : {}),
      },
    });

    await this.notificationsService.createBidStatusAlertForBrokerId({
      brokerId: updatedBid.brokerId,
      customerId: updatedBid.customerId,
      vehicleId: vehicle.id,
      bidId: updatedBid.id,
      lotNumber: vehicle.lotNumber,
      amount: Number(updatedBid.amount),
      status: updatedBid.status,
      source: 'desk',
    });

    this.liveBiddingGateway.emitBidStatusChange(vehicle.dealerId, updatedBid.brokerId, {
      bidId: updatedBid.id,
      vehicleId: vehicle.id,
      oldStatus: bid.status,
      newStatus: updatedBid.status,
    });

    return this.enrichWithHistory(updatedBid);
  }

  async findAll(query: BidQueryDto, actor?: AuthUser): Promise<PaginatedResponse<BidListItem>> {
    const { limit, offset } = normalizePagination(query);
    const search = query.search?.trim();
    const scope = actor
      ? await this.resolveActorScope(actor, query.dealerId, query.brokerId, query.customerId)
      : null;
    const accessibleAuctionAccountIds =
      actor && (actor.role === Role.broker || actor.role === Role.customer)
        ? await this.accessResolutionService.resolveAccessibleAccounts(actor.id, actor.role)
        : null;

    if (scope && !scope.hasAccess) {
      return {
        data: [],
        total: 0,
        limit,
        offset,
      };
    }

    if (accessibleAuctionAccountIds && accessibleAuctionAccountIds.length === 0) {
      return {
        data: [],
        total: 0,
        limit,
        offset,
      };
    }

    const where: Prisma.BidWhereInput = {
      brokerId: scope && 'brokerId' in scope ? scope.brokerId : query.brokerId,
      customerId: scope && 'customerId' in scope ? scope.customerId : query.customerId,
      source:
        scope && ('brokerId' in scope || 'customerId' in scope)
          ? { not: BidSource.sync }
          : undefined,
      vehicleId: query.vehicleId,
      status: query.status,
      vehicle:
        scope && 'dealerIds' in scope
          ? {
              dealerId: query.dealerId ?? { in: scope.dealerIds },
              ...(accessibleAuctionAccountIds
                ? { auctionAccountId: { in: accessibleAuctionAccountIds } }
                : {}),
            }
          : query.dealerId
            ? {
                dealerId: query.dealerId,
              }
            : undefined,
      ...(search
        ? {
            OR: [
              { vehicle: { lotNumber: { contains: search, mode: 'insensitive' } } },
              {
                broker: {
                  is: { user: { is: { name: { contains: search, mode: 'insensitive' } } } },
                },
              },
              {
                customer: {
                  is: { user: { is: { name: { contains: search, mode: 'insensitive' } } } },
                },
              },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.bid.findMany({
        where,
        include: {
          vehicle: {
            select: {
              id: true,
              lotNumber: true,
              year: true,
              make: true,
              model: true,
              imageUrl: true,
              sourceUrl: true,
              dealer: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          broker: {
            select: {
              id: true,
              user: {
                select: {
                  name: true,
                },
              },
            },
          },
          customer: {
            select: {
              id: true,
              user: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip: offset,
        take: limit,
      }),
      this.prisma.bid.count({ where }),
    ]);

    const submittedByUsers = await this.loadSubmittedByUsers(
      data.map((bid) => bid.enteredByUserId),
    );

    return {
      data: data.map((bid) => ({
        id: bid.id,
        vehicleId: bid.vehicleId,
        brokerId: bid.brokerId,
        customerId: bid.customerId,
        amount: bid.amount,
        status: bid.status,
        createdAt: bid.createdAt,
        version: bid.version,
        source: bid.source,
        auctionAccountId: bid.auctionAccountId,
        accessGrantId: bid.accessGrantId,
        enteredByUserId: bid.enteredByUserId,
        requestedAmount: bid.requestedAmount,
        approvedAmount: bid.approvedAmount,
        maxAllowedAmount: bid.maxAllowedAmount,
        rejectedReason: bid.rejectedReason,
        vehicle: {
          id: bid.vehicle.id,
          lotNumber: bid.vehicle.lotNumber,
          year: bid.vehicle.year,
          make: bid.vehicle.make,
          model: bid.vehicle.model,
          imageUrl: bid.vehicle.imageUrl,
          sourceUrl: bid.vehicle.sourceUrl,
        },
        dealer: bid.vehicle.dealer
          ? { id: bid.vehicle.dealer.id, name: bid.vehicle.dealer.name }
          : null,
        broker: bid.broker ? { id: bid.broker.id, name: bid.broker.user.name } : null,
        customer: bid.customer ? { id: bid.customer.id, name: bid.customer.user.name } : null,
        submittedBy: bid.enteredByUserId
          ? (submittedByUsers.get(bid.enteredByUserId) ?? null)
          : null,
      })),
      total,
      limit,
      offset,
    };
  }

  async findAllForUser(
    userId: string,
    query: BidQueryDto,
  ): Promise<PaginatedResponse<BidListItem>> {
    return this.findAll(query, {
      id: userId,
      email: '',
      role: 'customer' as AuthUser['role'],
    });
  }

  async findOne(id: string, actor?: AuthUser): Promise<BidWithHistory> {
    const bid = await this.prisma.bid.findUnique({ where: { id } });

    if (!bid) {
      throw new NotFoundException('Bid not found');
    }

    if (actor) {
      const scope = await this.resolveActorScope(actor);
      const isBrokerOrCustomer = scope && ('brokerId' in scope || 'customerId' in scope);

      if (
        isBrokerOrCustomer &&
        bid.auctionAccountId &&
        !(await this.accessResolutionService.hasActiveGrantForAccount(
          actor.id,
          actor.role,
          bid.auctionAccountId,
        ))
      ) {
        throw new NotFoundException('Bid not found');
      }

      const isScopedRecord =
        scope === null ||
        (scope.hasAccess &&
          (!('brokerId' in scope) || bid.brokerId === scope.brokerId) &&
          (!('customerId' in scope) || bid.customerId === scope.customerId));

      if (!isScopedRecord || (isBrokerOrCustomer && bid.source === BidSource.sync)) {
        throw new NotFoundException('Bid not found');
      }

      if (
        scope &&
        Array.isArray(scope.dealerIds) &&
        !('brokerId' in scope) &&
        !('customerId' in scope)
      ) {
        const vehicle = await this.prisma.vehicle.findUnique({
          where: { id: bid.vehicleId },
          select: { dealerId: true },
        });

        if (!vehicle || !scope.dealerIds.includes(vehicle.dealerId)) {
          throw new NotFoundException('Bid not found');
        }
      }
    }

    return this.enrichWithHistory(bid);
  }

  async updateStatus(id: string, dto: UpdateBidStatusDto): Promise<BidWithHistory> {
    const previous = await this.findOne(id);

    // Optimistic concurrency: if the caller supplied expectedVersion we
    // gate the UPDATE on it and bump the column. Concurrent writers will
    // see 0 affected rows and bubble up a 409 they can retry.
    let bid: Bid;
    if (dto.expectedVersion !== undefined) {
      const result = await this.prisma.bid.updateMany({
        where: { id, version: dto.expectedVersion },
        data: { status: dto.status, version: { increment: 1 } },
      });
      if (result.count === 0) {
        throw new ConflictException(
          'Bid was modified by another request. Re-read and retry with the latest version.',
        );
      }
      bid = await this.prisma.bid.findUniqueOrThrow({ where: { id } });
    } else {
      bid = await this.prisma.bid.update({
        where: { id },
        data: { status: dto.status, version: { increment: 1 } },
      });
    }

    if (previous.status !== bid.status) {
      const vehicle = await this.prisma.vehicle.findUnique({
        where: { id: bid.vehicleId },
        select: { id: true, lotNumber: true, dealerId: true },
      });

      if (vehicle) {
        await this.notificationsService.createBidStatusAlertForBrokerId({
          brokerId: bid.brokerId,
          customerId: bid.customerId,
          vehicleId: vehicle.id,
          bidId: bid.id,
          lotNumber: vehicle.lotNumber,
          amount: Number(bid.amount),
          status: bid.status,
          source: 'desk',
        });

        await this.activityService.record({
          dealerId: vehicle.dealerId,
          auctionAccountId: bid.auctionAccountId ?? undefined,
          brokerId: bid.brokerId,
          customerId: bid.customerId,
          vehicleId: bid.vehicleId,
          bidId: bid.id,
          type: 'bid_status_changed',
          title: 'Bid status changed',
          body: `Lot ${vehicle.lotNumber} moved from ${previous.status} to ${bid.status}.`,
          metadata: {
            oldStatus: previous.status,
            newStatus: bid.status,
            lotNumber: vehicle.lotNumber,
          },
        });
      }

      if (vehicle) {
        this.liveBiddingGateway.emitBidStatusChange(vehicle.dealerId, bid.brokerId, {
          bidId: bid.id,
          vehicleId: bid.vehicleId,
          oldStatus: previous.status,
          newStatus: bid.status,
        });
      }
    }

    return this.enrichWithHistory(bid);
  }

  private async enrichWithHistory(bid: Bid): Promise<BidWithHistory> {
    const [bidHistory, submittedByUsers] = await Promise.all([
      this.prisma.bid.findMany({
        where: {
          vehicleId: bid.vehicleId,
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 50,
        select: {
          id: true,
          amount: true,
          status: true,
          createdAt: true,
        },
      }),
      this.loadSubmittedByUsers([bid.enteredByUserId]),
    ]);

    return {
      ...bid,
      bidHistory,
      submittedBy: bid.enteredByUserId ? (submittedByUsers.get(bid.enteredByUserId) ?? null) : null,
    };
  }
}
