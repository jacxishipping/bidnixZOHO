import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { AuthUser } from '../../common/interfaces/auth-user.interface';

import { type McpJsonRpcRequest, McpService } from './mcp.service';

@UseGuards(JwtAuthGuard)
@Controller('mcp')
export class McpController {
  constructor(private readonly mcpService: McpService) {}

  @Get()
  getMetadata(@Req() req: { user: AuthUser }) {
    return this.mcpService.getServerInfo(req.user);
  }

  @Post()
  @HttpCode(200)
  async handleRpc(
    @Req() req: { user: AuthUser },
    @Body() body: McpJsonRpcRequest,
    @Res() res: ExpressResponse,
  ) {
    const response = await this.mcpService.handleRpc(body, req.user);
    if (response === null) {
      res.status(202).send();
      return;
    }

    res.status(200).json(response);
  }
}
