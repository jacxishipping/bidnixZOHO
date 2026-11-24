import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Logger,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { Role } from '../../common/enums/role.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { AuthUser } from '../../common/interfaces/auth-user.interface';

import { QueueService } from '../queue/queue.service';
import { AuctionAccountsService } from './auction-accounts.service';
import { AuctionAccountQueryDto } from './dto/auction-account-query.dto';
import { CreateAuctionAccountDto } from './dto/create-auction-account.dto';
import { UpdateAuctionAccountDto } from './dto/update-auction-account.dto';
import { CreateAccessGrantDto } from './dto/create-access-grant.dto';
import { BrowserlessViewerInteractionDto } from './dto/browserless-viewer-interaction.dto';
import { FinalizeCopartWebviewBidDto } from './dto/finalize-copart-webview-bid.dto';
import { GetCopartWebviewSessionDto } from './dto/get-copart-webview-session.dto';
import { PlaceCopartBidDto } from './dto/place-copart-bid.dto';
import { ValidateCopartWebviewBidDto } from './dto/validate-copart-webview-bid.dto';
import { CopartSessionService } from './copart-session.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('auction-accounts')
export class AuctionAccountsController {
  private readonly logger = new Logger(AuctionAccountsController.name);

  constructor(
    private readonly auctionAccountsService: AuctionAccountsService,
    private readonly copartSessionService: CopartSessionService,
    private readonly queueService: QueueService,
  ) {}

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'write')
  @Post()
  async create(@Body() dto: CreateAuctionAccountDto, @Req() req: { user: AuthUser }) {
    const account = await this.auctionAccountsService.create(dto, req.user);

    if (account.platform === 'copart') {
      await this.auctionAccountsService.startSetup(account.id, req.user);
      void this.setupAndQueueInitialCopartSync(account.id, req.user);
    }

    return account;
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get(':id/setup-status')
  getSetupStatus(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: { user: AuthUser }) {
    return this.auctionAccountsService.getSetupStatus(id, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'write')
  @Post(':id/setup/retry')
  async retrySetup(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: { user: AuthUser }) {
    await this.auctionAccountsService.startSetup(id, req.user);
    void this.setupAndQueueInitialCopartSync(id, req.user);

    return this.auctionAccountsService.getSetupStatus(id, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'write')
  @Patch(':id')
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAuctionAccountDto,
    @Req() req: { user: AuthUser },
  ) {
    const account = await this.auctionAccountsService.update(id, dto, req.user);

    if (dto.dealerId && account.platform === 'copart') {
      void this.queueService
        .enqueueSync({ accountId: id, actor: req.user, source: 'manual' })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `Unable to queue Copart sync after account ${id} reassignment: ${message}`,
          );
        });
    }

    return account;
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'write')
  @Post(':id/access-grants')
  createAccessGrant(
    @Param('id', new ParseUUIDPipe()) accountId: string,
    @Body() dto: CreateAccessGrantDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.auctionAccountsService.createAccessGrant(accountId, req.user, dto);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'write')
  @Delete(':id/access-grants/:grantId')
  async removeAccessGrant(
    @Param('id', new ParseUUIDPipe()) accountId: string,
    @Param('grantId', new ParseUUIDPipe()) grantId: string,
    @Req() req: { user: AuthUser },
  ) {
    await this.auctionAccountsService.removeAccessGrant(accountId, grantId, req.user);
    return { message: 'Access grant removed successfully' };
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get()
  findAll(@Query() query: AuctionAccountQueryDto, @Req() req: { user: AuthUser }) {
    return this.auctionAccountsService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get('copart-live')
  copartLive(@Req() req: { user: AuthUser }) {
    return this.auctionAccountsService.getCopartLiveFeed(req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get('copart-live/browserless-diagnostics')
  getBrowserlessDiagnostics(@Req() req: { user: AuthUser }) {
    if (req.user.role !== Role.ADMIN) {
      throw new ForbiddenException('Only administrators can view Browserless diagnostics');
    }

    return this.copartSessionService.getBrowserlessDiagnostics();
  }

  @AccessControl(AccessResource.BID, 'write')
  @Post('copart-live/bids')
  async placeCopartBid(@Body() dto: PlaceCopartBidDto, @Req() req: { user: AuthUser }) {
    await this.auctionAccountsService.getAccessibleAutomationAccount(dto.accountId, req.user);

    return this.queueService.enqueueBid({
      accountId: dto.accountId,
      vehicleId: dto.vehicleId,
      lotNumber: dto.lotNumber,
      amount: dto.amount,
      actor: req.user,
    });
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Post('copart-live/webview-session')
  getCopartWebviewSession(@Body() dto: GetCopartWebviewSessionDto, @Req() req: { user: AuthUser }) {
    return this.copartSessionService.getMobileSessionForActor(dto, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Post('copart-live/webview-session/prewarm')
  prewarmCopartWebviewSession(
    @Body() dto: GetCopartWebviewSessionDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.copartSessionService.prewarmMobileSessionForActor(dto, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Post('copart-live/ready')
  prepareCopartLiveAuction(
    @Body() dto: GetCopartWebviewSessionDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.copartSessionService.prepareLiveAuctionCookiesForActor(dto, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Post('copart-live/browserless-viewer-session')
  getCopartBrowserlessViewerSession(
    @Body() dto: GetCopartWebviewSessionDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.copartSessionService.getBrowserlessViewerSessionForActor(dto, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Post('copart-live/browserless-viewer-session/prewarm')
  prewarmCopartBrowserlessViewerSession(
    @Body() dto: GetCopartWebviewSessionDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.copartSessionService.prewarmBrowserlessViewerSessionForActor(dto, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get('copart-live/browserless-viewer-frame/:sessionId')
  async getCopartBrowserlessViewerFrame(
    @Param('sessionId') sessionId: string,
    @Res() res: ExpressResponse,
  ) {
    await this.copartSessionService['copartLiveBrowserlessViewerService'].streamFrames(
      sessionId,
      res,
    );
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get('copart-live/browserless-viewer-status/:sessionId')
  getCopartBrowserlessViewerStatus(
    @Param('sessionId') sessionId: string,
    @Res() res: ExpressResponse,
  ) {
    this.copartSessionService['copartLiveBrowserlessViewerService'].streamStatus(sessionId, res);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Post('copart-live/browserless-viewer-interaction/:sessionId')
  sendCopartBrowserlessViewerInteraction(
    @Param('sessionId') sessionId: string,
    @Body() dto: BrowserlessViewerInteractionDto,
  ) {
    return this.copartSessionService['copartLiveBrowserlessViewerService'].interact(sessionId, dto);
  }

  @AccessControl(AccessResource.BID, 'write')
  @Post('copart-live/bid-check')
  validateCopartWebviewBid(
    @Body() dto: ValidateCopartWebviewBidDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.copartSessionService.validateMobileBidForActor(dto, req.user);
  }

  @AccessControl(AccessResource.BID, 'write')
  @Post('copart-live/bid-success')
  finalizeCopartWebviewBid(
    @Body() dto: FinalizeCopartWebviewBidDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.copartSessionService.finalizeMobileBidForActor(dto, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'write')
  @Delete(':id')
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.auctionAccountsService.remove(id);

    return {
      message: 'Auction account deleted successfully',
    };
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'write')
  @Post(':id/copart-session')
  runCopartSession(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: { user: AuthUser }) {
    return this.copartSessionService.runForAccount(id, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get('jobs/bid/:jobId')
  getBidJobStatus(@Param('jobId') jobId: string, @Req() req: { user: AuthUser }) {
    return this.queueService.getBidJobStatus(jobId, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get('jobs/sync/:jobId')
  getSyncJobStatus(@Param('jobId') jobId: string, @Req() req: { user: AuthUser }) {
    return this.queueService.getSyncJobStatus(jobId, req.user);
  }

  private async setupAndQueueInitialCopartSync(accountId: string, actor: AuthUser) {
    try {
      await this.copartSessionService.runForAccount(accountId, actor, { loginOnly: true });
      const job = await this.queueService.enqueueSync({ accountId, actor, source: 'manual' });
      this.logger.log(`Initial Copart sync ${job.status} for account ${accountId}: ${job.jobId}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Copart setup or initial sync queue failed for account ${accountId}: ${message}`,
      );
    }
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get(':id/copart-sale-list')
  async getCopartSaleList(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('url') url: string,
    @Req() req: { user: AuthUser },
  ) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url ?? '');
    } catch {
      throw new BadRequestException('Valid Copart sale list URL is required');
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    const isCopartHost = hostname === 'copart.com' || hostname.endsWith('.copart.com');
    const isSaleListPath =
      parsedUrl.pathname.includes('saleListResult') || parsedUrl.search.includes('saleListResult');

    if (parsedUrl.protocol !== 'https:' || !isCopartHost || !isSaleListPath) {
      throw new BadRequestException('Valid Copart sale list URL is required');
    }

    // Calls the session scraper for ad-hoc list viewing
    return this.copartSessionService.scrapeSaleList(id, parsedUrl.toString(), req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT, 'read')
  @Get(':id/copart-auction-calendar')
  async getCopartAuctionCalendar(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('refresh') refresh: string | undefined,
    @Req() req: { user: AuthUser },
  ) {
    // Return cached calendar data from the last sync unless an explicit
    // refresh is requested. This avoids launching a browser on every call.
    if (!refresh || refresh !== 'true') {
      const cached = await this.auctionAccountsService.getCachedAuctionCalendar(id, req.user);
      if (cached) {
        return cached;
      }
    }

    // Fall back to an on-demand scrape when no cached data is available
    // or when the caller explicitly requested a fresh scrape.
    return this.copartSessionService.scrapeAuctionCalendar(id, req.user);
  }
}
