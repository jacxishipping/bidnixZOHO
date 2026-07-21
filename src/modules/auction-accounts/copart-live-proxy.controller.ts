import { All, Controller, Param, Req, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';

import { CopartLiveProxyService } from './copart-live-proxy.service';

@SkipThrottle({ short: true, medium: true, long: true })
@Controller('auction-accounts/copart-live')
export class CopartLiveProxyController {
  constructor(private readonly copartLiveProxyService: CopartLiveProxyService) {}

  @All('proxy/:sessionId')
  proxyHttp(
    @Param('sessionId') sessionId: string,
    @Req() req: ExpressRequest,
    @Res() res: ExpressResponse,
  ) {
    return this.copartLiveProxyService.proxyHttp(sessionId, req, res);
  }
}
