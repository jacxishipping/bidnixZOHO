import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, createHash } from 'crypto';

import { PrismaService } from '../database/prisma.service';

import { AuthSessionDto } from './dto/auth-response.dto';

const REFRESH_TOKEN_EXPIRY_DAYS = 30;
const MAX_TOKENS_PER_USER = 10;

export type SessionMetadata = {
  clientIp?: string;
  userAgent?: string | null;
  impersonatedByUserId?: string | null;
  supportReason?: string | null;
};

export type RevokedSessionInfo = {
  id: string;
  userId: string;
  ipAddress: string | null;
  userAgent: string | null;
};

@Injectable()
export class RefreshTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async createToken(
    userId: string,
    metadata?: SessionMetadata,
  ): Promise<{ rawToken: string; session: AuthSessionDto }> {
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
        impersonatedByUserId: metadata?.impersonatedByUserId ?? null,
        supportReason: metadata?.supportReason?.slice(0, 240) ?? null,
      },
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
        ipAddress: true,
        userAgent: true,
        impersonatedByUserId: true,
        supportReason: true,
      },
    });

    await this.pruneOldTokens(userId);

    return { rawToken, session };
  }

  async rotateToken(
    rawToken: string,
    metadata?: SessionMetadata,
  ): Promise<{ userId: string; newToken: string; session: AuthSessionDto } | null> {
    const tokenHash = this.hashToken(rawToken);

    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
        expiresAt: true,
        ipAddress: true,
        userAgent: true,
        impersonatedByUserId: true,
        supportReason: true,
      },
    });

    if (!existing || existing.revokedAt || existing.expiresAt <= new Date()) {
      if (existing?.revokedAt) {
        // Possible token reuse attack — revoke all tokens for this user.
        await this.revokeAllForUser(existing.userId);
      }
      return null;
    }

    // Revoke the old token and create a new one atomically, guarding against concurrent TOCTOU rotation.
    const newRawToken = randomBytes(48).toString('hex');
    const newTokenHash = this.hashToken(newRawToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);
    const now = new Date();

    const session = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: now },
      });

      if (revoked.count !== 1) {
        return null;
      }

      return tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: newTokenHash,
          expiresAt,
          ipAddress: metadata?.clientIp ?? existing.ipAddress,
          userAgent: metadata?.userAgent?.slice(0, 512) ?? existing.userAgent,
          impersonatedByUserId:
            metadata?.impersonatedByUserId ?? existing.impersonatedByUserId ?? null,
          supportReason: metadata?.supportReason?.slice(0, 240) ?? existing.supportReason ?? null,
          lastUsedAt: now,
        },
        select: {
          id: true,
          createdAt: true,
          expiresAt: true,
          revokedAt: true,
          lastUsedAt: true,
          ipAddress: true,
          userAgent: true,
          impersonatedByUserId: true,
          supportReason: true,
        },
      });
    });

    if (!session) {
      await this.revokeAllForUser(existing.userId);
      return null;
    }

    return { userId: existing.userId, newToken: newRawToken, session };
  }

  async revokeToken(rawToken: string): Promise<RevokedSessionInfo | null> {
    const tokenHash = this.hashToken(rawToken);

    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        ipAddress: true,
        userAgent: true,
        revokedAt: true,
        expiresAt: true,
      },
    });

    if (!existing || existing.revokedAt || existing.expiresAt <= new Date()) {
      return null;
    }

    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return {
      id: existing.id,
      userId: existing.userId,
      ipAddress: existing.ipAddress,
      userAgent: existing.userAgent,
    };
  }

  async revokeAllForUser(userId: string): Promise<RevokedSessionInfo[]> {
    const sessions = await this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null },
      select: {
        id: true,
        userId: true,
        ipAddress: true,
        userAgent: true,
      },
    });

    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return sessions;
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
        impersonatedByUserId: true,
        supportReason: true,
      },
    });
  }

  async revokeSessionForUser(userId: string, sessionId: string): Promise<RevokedSessionInfo> {
    const session = await this.prisma.refreshToken.findFirst({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
      },
      select: {
        id: true,
        userId: true,
        ipAddress: true,
        userAgent: true,
      },
    });

    if (!session) {
      throw new NotFoundException('Session not found');
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    return session;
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
