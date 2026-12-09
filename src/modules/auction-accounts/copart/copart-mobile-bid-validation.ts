import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { Role } from '../../../common/enums/role.enum';
import { AuthUser } from '../../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import { ActivityService } from '../../activity/activity.service';
import { AuctionAutomationAccount } from '../auction-accounts.service';
import type { CopartMobileBidValidationResult } from '../copart-session.service';
import { ValidateCopartWebviewBidDto } from '../dto/validate-copart-webview-bid.dto';

export interface CopartMobileBidValidationContext {
  auctionAccountsService: {
    getAccessibleAutomationAccount(
      accountId: string,
      actor: AuthUser,
    ): Promise<AuctionAutomationAccount>;
  };
  prisma: PrismaService;
  activityService: ActivityService;
  resolveCopartWebviewTargetUrl(targetUrl?: string | null, lotNumber?: string | null): string;
  findTrackedVehicleForBid(
    dealerId: string,
    auctionAccountId: string,
    vehicleId: string | undefined,
    lotNumber: string,
  ): Promise<{ id: string } | null>;
}

export async function validateMobileBidForActor(
  context: CopartMobileBidValidationContext,
  dto: ValidateCopartWebviewBidDto,
  actor: AuthUser,
): Promise<CopartMobileBidValidationResult> {
  const account = await context.auctionAccountsService.getAccessibleAutomationAccount(
    dto.accountId,
    actor,
  );

  if (account.platform !== 'copart') {
    throw new BadRequestException(
      'Secure mobile WebView bid validation is only available for Copart accounts today',
    );
  }

  const lotNumber = dto.lotNumber.trim();
  const targetUrl = context.resolveCopartWebviewTargetUrl(dto.targetUrl, lotNumber);
  const amount = Number(dto.amount);
  const isJoinValidation = amount <= 0;
  const vehicle = await context.findTrackedVehicleForBid(
    account.dealerId,
    account.id,
    dto.vehicleId,
    lotNumber,
  );

  let allowed = true;
  let message = isJoinValidation
    ? 'Live auction join approved for Copart handoff.'
    : 'Bid approved for Copart handoff.';
  let maxAllowedAmount: number | null = null;
  let remainingDailyBids: number | null = null;
  let brokerId: string | null = null;
  let customerId: string | null = null;

  if (actor.role === Role.BROKER) {
    const broker = await context.prisma.broker.findUnique({
      where: { userId: actor.id },
      select: { id: true, dealerId: true },
    });

    if (!broker || broker.dealerId !== account.dealerId) {
      throw new ForbiddenException('Broker profile not found for this Copart workspace');
    }

    brokerId = broker.id;
  }

  if (actor.role === Role.CUSTOMER) {
    const customer = await context.prisma.customer.findUnique({
      where: { userId: actor.id },
      select: {
        id: true,
        dealerId: true,
        policy: {
          select: {
            maxBidAmount: true,
            maxDailyBids: true,
            allowLiveBidding: true,
          },
        },
      },
    });

    if (!customer || customer.dealerId !== account.dealerId) {
      throw new ForbiddenException('Customer profile not found for this Copart workspace');
    }

    customerId = customer.id;
    maxAllowedAmount =
      customer.policy?.maxBidAmount != null ? Number(customer.policy.maxBidAmount) : null;

    if (customer.policy && !customer.policy.allowLiveBidding) {
      allowed = false;
      message = 'Live bidding is disabled for this customer policy.';
    } else if (!isJoinValidation && maxAllowedAmount != null && amount > maxAllowedAmount) {
      allowed = false;
      message = `Bid exceeds the configured customer limit of $${maxAllowedAmount.toLocaleString('en-US')}.`;
    } else if (!isJoinValidation && customer.policy?.maxDailyBids != null) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const todaysBidCount = await context.prisma.activityEvent.count({
        where: {
          dealerId: account.dealerId,
          customerId: customer.id,
          type: { in: ['bid_requested', 'bid_submitted'] },
          createdAt: { gte: startOfDay },
        },
      });

      remainingDailyBids = Math.max(customer.policy.maxDailyBids - todaysBidCount, 0);

      if (todaysBidCount >= customer.policy.maxDailyBids) {
        allowed = false;
        message = 'Daily live bidding limit reached for this customer.';
      }
    }
  }

  if (!isJoinValidation) {
    await context.activityService.record({
      dealerId: account.dealerId,
      actorUserId: actor.id,
      brokerId,
      customerId,
      auctionAccountId: account.id,
      vehicleId: vehicle?.id,
      type: actor.role === Role.CUSTOMER ? 'bid_requested' : 'bid_submitted',
      title: allowed ? 'Secure WebView bid approved' : 'Secure WebView bid blocked',
      body: `${allowed ? 'Allowed' : 'Blocked'} $${amount.toLocaleString('en-US')} for lot ${lotNumber} from the mobile secure auction view.`,
      metadata: {
        channel: 'mobile',
        source: 'secure_webview',
        allowed,
        targetUrl,
        lotNumber,
        amount,
        vehicleId: vehicle?.id ?? dto.vehicleId ?? null,
        maxAllowedAmount,
        remainingDailyBids,
        reason: message,
      },
    });
  }

  return {
    accountId: account.id,
    vehicleId: vehicle?.id ?? dto.vehicleId ?? null,
    lotNumber,
    amount,
    allowed,
    message,
    maxAllowedAmount,
    remainingDailyBids,
  };
}
