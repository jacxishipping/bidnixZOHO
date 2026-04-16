import { Injectable } from '@nestjs/common';
import { randomBytes, createHash } from 'crypto';

import { PrismaService } from '../database/prisma.service';

const REFRESH_TOKEN_EXPIRY_DAYS = 30;
const MAX_TOKENS_PER_USER = 10;

@Injectable()
export class RefreshTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async createToken(userId: string): Promise<string> {
    const rawToken = randomBytes(48).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: { userId, tokenHash, expiresAt },
    });

    await this.pruneOldTokens(userId);

    return rawToken;
  }

  async rotateToken(rawToken: string): Promise<{ userId: string; newToken: string } | null> {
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

    await this.prisma.$transaction([
      this.prisma.refreshToken.update({
        where: { tokenHash },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshToken.create({
        data: { userId: existing.userId, tokenHash: newTokenHash, expiresAt },
      }),
    ]);

    return { userId: existing.userId, newToken: newRawToken };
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
