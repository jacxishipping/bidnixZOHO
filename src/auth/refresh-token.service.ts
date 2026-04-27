import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, createHash } from 'crypto';

import { PrismaService } from '../database/prisma.service';

import { AuthSessionDto } from './dto/auth-response.dto';

const REFRESH_TOKEN_EXPIRY_DAYS = 30;
const MAX_TOKENS_PER_USER = 10;

export type SessionMetadata = {
  clientIp?: string;
  userAgent?: string | null;
};

@Injectable()
export class RefreshTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async createToken(userId: string, metadata?: SessionMetadata): Promise<{ rawToken: string; session: AuthSessionDto }> {
    const rawToken = randomBytes(48).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    const session = await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
        ipAddress: metadata?.clientIp,
        userAgent: metadata?.userAgent?.slice(0, 512) ?? null,
      },
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
        ipAddress: true,
        userAgent: true,
      },
    });

    await this.pruneOldTokens(userId);

    return { rawToken, session };
  }

  async rotateToken(rawToken: string, metadata?: SessionMetadata): Promise<{ userId: string; newToken: string; session: AuthSessionDto } | null> {
    const tokenHash = this.hashToken(rawToken);

    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!existing || existing.revokedAt || existing.expiresAt <= new Date()) {
      if (existing?.revokedAt) {
        // Possible token reuse attack — revoke all tokens for this user.
        await this.revokeAllForUser(existing.userId);
      }
      return null;
    }

    // Revoke the old token and create a new one atomically.
    const newRawToken = randomBytes(48).toString('hex');
    const newTokenHash = this.hashToken(newRawToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    const [, session] = await this.prisma.$transaction([
      this.prisma.refreshToken.update({
        where: { tokenHash },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: newTokenHash,
          expiresAt,
          ipAddress: metadata?.clientIp ?? existing.ipAddress,
          userAgent: metadata?.userAgent?.slice(0, 512) ?? existing.userAgent,
          lastUsedAt: new Date(),
        },
        select: {
          id: true,
          createdAt: true,
          expiresAt: true,
          revokedAt: true,
          lastUsedAt: true,
          ipAddress: true,
          userAgent: true,
        },
      }),
    ]);

    return { userId: existing.userId, newToken: newRawToken, session };
  }

  async revokeToken(rawToken: string): Promise<void> {
    const tokenHash = this.hashToken(rawToken);

    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async listSessionsForUser(userId: string): Promise<AuthSessionDto[]> {
    return this.prisma.refreshToken.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
        ipAddress: true,
        userAgent: true,
      },
    });
  }

  async revokeSessionForUser(userId: string, sessionId: string): Promise<void> {
    const result = await this.prisma.refreshToken.updateMany({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    if (result.count === 0) {
      throw new NotFoundException('Session not found');
    }
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async pruneOldTokens(userId: string): Promise<void> {
    const tokens = await this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });

    if (tokens.length > MAX_TOKENS_PER_USER) {
      const idsToRevoke = tokens.slice(MAX_TOKENS_PER_USER).map((t) => t.id);
      await this.prisma.refreshToken.updateMany({
        where: { id: { in: idsToRevoke } },
        data: { revokedAt: new Date() },
      });
    }
  }
}
