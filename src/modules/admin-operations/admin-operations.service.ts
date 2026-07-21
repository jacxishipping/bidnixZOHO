import { Injectable } from '@nestjs/common';
import { EmailOutboxStatus, Role, UserStatus } from '@prisma/client';

import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { QueueJobSummary, QueueService } from '../queue/queue.service';
import { AuctionAccountsService } from '../auction-accounts/auction-accounts.service';

import { AdminAccountHealthQueryDto } from './dto/admin-account-health-query.dto';
import { AdminFailedJobsQueryDto } from './dto/admin-failed-jobs-query.dto';

type AccountHealthState = 'healthy' | 'attention' | 'failed' | 'inactive';

export type AdminAuctionAccountHealthItem = {
  id: string;
  dealerId: string;
  dealerName: string;
  platform: string;
  status: string;
  accountEmail: string;
  accessGrantCount: number;
  lastRunStatus: string | null;
  checkedAt: string | null;
  cookieExpiresAt: string | null;
  loginMode: 'cached' | 'fresh' | null;
  accountName: string | null;
  extractedData: string | null;
  healthState: AccountHealthState;
};

@Injectable()
export class AdminOperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
    private readonly auctionAccountsService: AuctionAccountsService,
  ) {}

  async listFailedJobs(
    query: AdminFailedJobsQueryDto,
  ): Promise<PaginatedResponse<QueueJobSummary>> {
    const { limit, offset } = normalizePagination(query);
    const allJobs = await this.queueService.listFailedJobs({
      type: query.type,
      limit: Math.min(offset + limit, 100),
    });

    return {
      data: allJobs.slice(offset, offset + limit),
      total: allJobs.length,
      limit,
      offset,
    };
  }

  retrySyncJob(jobId: string) {
    return this.queueService.retrySyncJob(jobId);
  }

  async getSecurityPosture() {
    const [
      pendingEmail,
      failedEmail,
      exhaustedEmail,
      suspendedUsers,
      archivedUsers,
      privilegedUsers,
      mfaEnabledUsers,
    ] = await Promise.all([
      this.prisma.emailOutbox.count({ where: { status: EmailOutboxStatus.pending } }),
      this.prisma.emailOutbox.count({
        where: { status: EmailOutboxStatus.failed, attempts: { lt: 6 } },
      }),
      this.prisma.emailOutbox.count({
        where: { status: EmailOutboxStatus.failed, attempts: { gte: 6 } },
      }),
      this.prisma.user.count({ where: { status: UserStatus.suspended } }),
      this.prisma.user.count({ where: { status: UserStatus.archived } }),
      this.prisma.user.count({
        where: { role: { in: [Role.admin, Role.dealer] }, status: UserStatus.active },
      }),
      this.prisma.user.count({
        where: {
          role: { in: [Role.admin, Role.dealer] },
          status: UserStatus.active,
          mfaEnabledAt: { not: null },
        },
      }),
    ]);

    return {
      email: { pending: pendingEmail, retrying: failedEmail, exhausted: exhaustedEmail },
      users: { suspended: suspendedUsers, archived: archivedUsers },
      mfa: { eligible: privilegedUsers, enabled: mfaEnabledUsers },
    };
  }

  async listAuctionAccountHealth(
    query: AdminAccountHealthQueryDto,
    _actor: AuthUser,
  ): Promise<PaginatedResponse<AdminAuctionAccountHealthItem>> {
    const where = {
      deletedAt: null,
      ...(query.dealerId ? { dealerId: query.dealerId } : {}),
      ...(query.platform ? { platform: query.platform } : {}),
    };
    const accounts = await this.prisma.auctionAccount.findMany({
      where,
      select: {
        id: true,
        dealerId: true,
        platform: true,
        status: true,
        lastRunStatus: true,
        lastRunAt: true,
        lastSessionExpiresAt: true,
        lastRunDetails: true,
        lastExtractedValue: true,
        dealer: { select: { name: true } },
        accessGrants: { select: { id: true } },
      },
      orderBy: [{ lastRunAt: 'desc' }, { updatedAt: 'desc' }],
      take: 100,
    });

    const mapped = await Promise.all(
      accounts.map(async (account) => {
        const details = this.auctionAccountsService.parseAuctionRunDetails(
          account.lastRunDetails ?? null,
        );
        const automationAccount = await this.auctionAccountsService.getAutomationAccountById(
          account.id,
        );
        const checkedAt = details?.checkedAt ?? account.lastRunAt?.toISOString() ?? null;
        const cookieExpiresAt =
          details?.cookieExpiresAt ?? account.lastSessionExpiresAt?.toISOString() ?? null;
        const expiresAtMs = cookieExpiresAt ? Date.parse(cookieExpiresAt) : Number.NaN;
        const isExpired = !Number.isNaN(expiresAtMs) && expiresAtMs <= Date.now();
        const isExpiringSoon =
          !Number.isNaN(expiresAtMs) &&
          expiresAtMs > Date.now() &&
          expiresAtMs - Date.now() <= 2 * 60 * 60 * 1000;
        const healthState: AccountHealthState =
          account.status !== 'active'
            ? 'inactive'
            : account.lastRunStatus === 'failed'
              ? 'failed'
              : isExpired || isExpiringSoon
                ? 'attention'
                : 'healthy';

        return {
          id: account.id,
          dealerId: account.dealerId,
          dealerName: account.dealer.name,
          platform: account.platform,
          status: account.status,
          accountEmail: automationAccount.email,
          accessGrantCount: account.accessGrants.length,
          lastRunStatus: account.lastRunStatus,
          checkedAt,
          cookieExpiresAt,
          loginMode: details?.loginMode ?? null,
          accountName: details?.accountName ?? null,
          extractedData: details?.extractedData ?? account.lastExtractedValue ?? null,
          healthState,
        } satisfies AdminAuctionAccountHealthItem;
      }),
    );

    const filtered = query.failedOnly
      ? mapped.filter(
          (account) => account.healthState === 'failed' || account.healthState === 'attention',
        )
      : mapped;
    const { limit, offset } = normalizePagination(query);

    return {
      data: filtered.slice(offset, offset + limit),
      total: filtered.length,
      limit,
      offset,
    };
  }
}
