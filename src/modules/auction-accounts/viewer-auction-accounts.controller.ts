import { Body, Controller, Get, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { AuthUser } from '../../common/interfaces/auth-user.interface';

import { BrowserlessViewerInteractionDto } from './dto/browserless-viewer-interaction.dto';
import { GetCopartWebviewSessionDto } from './dto/get-copart-webview-session.dto';
import { CopartSessionService } from './copart-session.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('auction-accounts')
export class ViewerAuctionAccountsController {
  constructor(private readonly copartSessionService: CopartSessionService) {}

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
}
