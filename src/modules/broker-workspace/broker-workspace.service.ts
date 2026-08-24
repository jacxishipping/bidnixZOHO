import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { CreateSavedSearchDto } from './dto/create-saved-search.dto';
import { ToggleWatchlistDto } from './dto/toggle-watchlist.dto';

@Injectable()
export class BrokerWorkspaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  async getWatchlist(userId: string) {
    const actor = await this.resolveWatchlistActor(userId);

    return this.prisma.watchlistItem.findMany({
      where: actor.kind === 'broker' ? { brokerId: actor.id } : { customerId: actor.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        vehicle: {
          include: {
            broker: {
              select: {
                id: true,
                brokerCode: true,
                user: { select: { id: true, name: true } },
              },
            },
            customer: {
              select: {
                id: true,
                customerCode: true,
                user: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });
  }

  async getDealerWatchlist(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user || user.role !== Role.dealer) {
      throw new ForbiddenException('Dealer access is required');
    }

    const dealers = await this.prisma.dealer.findMany({
      where: { ownerId: userId },
      select: { id: true },
    });
    const dealerIds = dealers.map((dealer) => dealer.id);

    if (!dealerIds.length) {
      return [];
    }

    return this.prisma.watchlistItem.findMany({
      where: { vehicle: { dealerId: { in: dealerIds } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        vehicle: {
          include: {
            broker: {
              select: {
                id: true,
                brokerCode: true,
                user: { select: { id: true, name: true } },
              },
            },
            customer: {
              select: {
                id: true,
                customerCode: true,
                user: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });
  }

  async addToWatchlist(userId: string, dto: ToggleWatchlistDto) {
    const actor = await this.resolveWatchlistActor(userId);
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId } });

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found in assigned inventory');
    }

    if (actor.kind === 'broker' && vehicle.brokerId !== actor.id) {
      throw new NotFoundException('Vehicle not found in broker inventory');
    }

    if (actor.kind === 'customer' && vehicle.customerId !== actor.id) {
      throw new NotFoundException('Vehicle not found in customer inventory');
    }

    const item = await this.prisma.watchlistItem.upsert({
      where:
        actor.kind === 'broker'
          ? {
              brokerId_vehicleId: {
                brokerId: actor.id,
                vehicleId: dto.vehicleId,
              },
            }
          : {
              customerId_vehicleId: {
                customerId: actor.id,
                vehicleId: dto.vehicleId,
              },
            },
      update: {
        notes: dto.notes,
      },
      create: {
        brokerId: actor.kind === 'broker' ? actor.id : null,
        customerId: actor.kind === 'customer' ? actor.id : null,
        vehicleId: dto.vehicleId,
        notes: dto.notes,
      },
    });

    await this.activityService.record({
      dealerId: actor.dealerId,
      actorUserId: userId,
      brokerId: actor.kind === 'broker' ? actor.id : vehicle.brokerId,
      customerId: actor.kind === 'customer' ? actor.id : vehicle.customerId,
      vehicleId: vehicle.id,
      type: 'watchlist_added',
      title: actor.kind === 'customer' ? 'Customer watchlist updated' : 'Broker watchlist updated',
      body: `Lot ${vehicle.lotNumber} was added to the watchlist.`,
      metadata: {
        watchlistItemId: item.id,
        actorType: actor.kind,
        lotNumber: vehicle.lotNumber,
      },
    });

    return item;
  }

  async removeFromWatchlist(userId: string, vehicleId: string) {
    const actor = await this.resolveWatchlistActor(userId);

    const existing = await this.prisma.watchlistItem.findFirst({
      where:
        actor.kind === 'broker'
          ? { brokerId: actor.id, vehicleId }
          : { customerId: actor.id, vehicleId },
      include: {
        vehicle: {
          select: {
            id: true,
            lotNumber: true,
            brokerId: true,
            customerId: true,
          },
        },
      },
    });

    const result = await this.prisma.watchlistItem.deleteMany({
      where: {
        ...(actor.kind === 'broker' ? { brokerId: actor.id } : { customerId: actor.id }),
        vehicleId,
      },
    });

    if (result.count > 0 && existing?.vehicle) {
      await this.activityService.record({
        dealerId: actor.dealerId,
        actorUserId: userId,
        brokerId: actor.kind === 'broker' ? actor.id : existing.vehicle.brokerId,
        customerId: actor.kind === 'customer' ? actor.id : existing.vehicle.customerId,
        vehicleId: existing.vehicle.id,
        type: 'watchlist_removed',
        title:
          actor.kind === 'customer' ? 'Customer watchlist updated' : 'Broker watchlist updated',
        body: `Lot ${existing.vehicle.lotNumber} was removed from the watchlist.`,
        metadata: {
          actorType: actor.kind,
          lotNumber: existing.vehicle.lotNumber,
        },
      });
    }

    return { removed: true };
  }

  async getSavedSearches(userId: string) {
    const actor = await this.resolveWatchlistActor(userId);

    return this.prisma.savedSearch.findMany({
      where: actor.kind === 'broker' ? { brokerId: actor.id } : { customerId: actor.id },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
  }

  async createSavedSearch(userId: string, dto: CreateSavedSearchDto) {
    const actor = await this.resolveWatchlistActor(userId);

    const savedSearch = await this.prisma.savedSearch.create({
      data: {
        brokerId: actor.kind === 'broker' ? actor.id : null,
        customerId: actor.kind === 'customer' ? actor.id : null,
        name: dto.name.trim(),
        filters: dto.filters ?? {},
      },
    });

    await this.activityService.record({
      dealerId: actor.dealerId,
      actorUserId: userId,
      brokerId: actor.kind === 'broker' ? actor.id : null,
      customerId: actor.kind === 'customer' ? actor.id : null,
      type: 'saved_search_created',
      title:
        actor.kind === 'customer' ? 'Customer saved search created' : 'Broker saved search created',
      body: `Saved search '${savedSearch.name}' was created.`,
      metadata: { savedSearchId: savedSearch.id, actorType: actor.kind },
    });

    return savedSearch;
  }

  async updateSavedSearch(userId: string, id: string, dto: CreateSavedSearchDto) {
    const actor = await this.resolveWatchlistActor(userId);

    const existing = await this.prisma.savedSearch.findFirst({
      where: actor.kind === 'broker' ? { id, brokerId: actor.id } : { id, customerId: actor.id },
    });

    if (!existing) {
      throw new NotFoundException('Saved search not found');
    }

    const savedSearch = await this.prisma.savedSearch.update({
      where: { id },
      data: {
        name: dto.name.trim(),
        filters: dto.filters ?? {},
      },
    });

    await this.activityService.record({
      dealerId: actor.dealerId,
      actorUserId: userId,
      brokerId: actor.kind === 'broker' ? actor.id : null,
      customerId: actor.kind === 'customer' ? actor.id : null,
      type: 'saved_search_updated',
      title:
        actor.kind === 'customer' ? 'Customer saved search updated' : 'Broker saved search updated',
      body: `Saved search '${savedSearch.name}' was updated.`,
      metadata: { savedSearchId: savedSearch.id, actorType: actor.kind },
    });

    return savedSearch;
  }

  async deleteSavedSearch(userId: string, id: string) {
    const actor = await this.resolveWatchlistActor(userId);

    const existing = await this.prisma.savedSearch.findFirst({
      where: actor.kind === 'broker' ? { id, brokerId: actor.id } : { id, customerId: actor.id },
    });

    if (!existing) {
      throw new NotFoundException('Saved search not found');
    }

    await this.prisma.savedSearch.delete({ where: { id } });

    await this.activityService.record({
      dealerId: actor.dealerId,
      actorUserId: userId,
      brokerId: actor.kind === 'broker' ? actor.id : null,
      customerId: actor.kind === 'customer' ? actor.id : null,
      type: 'saved_search_removed',
      title:
        actor.kind === 'customer' ? 'Customer saved search removed' : 'Broker saved search removed',
      body: `Saved search '${existing.name}' was removed.`,
      metadata: { savedSearchId: existing.id, actorType: actor.kind },
    });

    return { removed: true };
  }

  async getCustomerSavedSearchesForBroker(userId: string) {
    const broker = await this.resolveBroker(userId);
    const now = new Date();
    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        dealerId: broker.dealerId,
        brokerId: broker.id,
        customerId: { not: null },
        status: 'active',
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      select: { customerId: true },
    });
    const customerIds = Array.from(
      new Set(grants.map((grant) => grant.customerId).filter((id): id is string => Boolean(id))),
    );

    if (!customerIds.length) return [];

    return this.prisma.savedSearch.findMany({
      where: { customerId: { in: customerIds } },
      include: {
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  private async resolveBroker(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user || user.role !== Role.broker) {
      throw new ForbiddenException('Broker access is required');
    }

    const broker = await this.prisma.broker.findUnique({
      where: { userId },
      select: { id: true, dealerId: true },
    });

    if (!broker) {
      throw new ForbiddenException('Broker profile not found');
    }

    return broker;
  }

  private async resolveWatchlistActor(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) {
      throw new ForbiddenException('Authenticated user not found');
    }

    if (user.role === Role.broker) {
      const broker = await this.resolveBroker(userId);
      return { kind: 'broker' as const, id: broker.id, dealerId: broker.dealerId };
    }

    if (user.role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId },
        select: { id: true, dealerId: true },
      });

      if (!customer) {
        throw new ForbiddenException('Customer profile not found');
      }

      return { kind: 'customer' as const, id: customer.id, dealerId: customer.dealerId };
    }

    throw new ForbiddenException('Watchlist access is limited to brokers and customers');
  }
}
