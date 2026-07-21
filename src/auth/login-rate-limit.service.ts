import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

export interface LoginRateLimitPolicy {
  limit: number;
  windowMs: number;
  message: string;
}

type AttemptWindow = {
  count: number;
  resetAt: Date;
};

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export const ACCESS_CODE_RATE_LIMITS = {
  perIp: {
    limit: 15,
    windowMs: FIFTEEN_MINUTES_MS,
    message: 'Too many access-code login attempts from this IP.',
  },
  perCodeAndIp: {
    limit: 5,
    windowMs: FIFTEEN_MINUTES_MS,
    message: 'Too many attempts for this access code from this IP.',
  },
} satisfies Record<string, LoginRateLimitPolicy>;

@Injectable()
export class LoginRateLimitService {
  constructor(private readonly prisma: PrismaService) {}

  async assertAllowed(key: string, policy: LoginRateLimitPolicy): Promise<void> {
    const attempt = await this.getActiveAttempt(key);

    if (!attempt || attempt.count < policy.limit) {
      return;
    }

    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((attempt.resetAt.getTime() - Date.now()) / 1000),
    );
    throw new HttpException(
      `${policy.message} Try again in ${retryAfterSeconds} seconds.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  async recordFailure(key: string, policy: LoginRateLimitPolicy): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const now = new Date();
      const current = await transaction.loginRateLimit.findUnique({
        where: { key },
      });

      if (!current || current.resetAt <= now) {
        await transaction.loginRateLimit.upsert({
          where: { key },
          update: {
            count: 1,
            resetAt: new Date(now.getTime() + policy.windowMs),
          },
          create: {
            key,
            count: 1,
            resetAt: new Date(now.getTime() + policy.windowMs),
          },
        });
        return;
      }

      await transaction.loginRateLimit.update({
        where: { key },
        data: {
          count: {
            increment: 1,
          },
        },
      });
    });
  }

  async resetMany(keys: string[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }

    await this.prisma.loginRateLimit.deleteMany({
      where: {
        key: {
          in: keys,
        },
      },
    });
  }

  private async getActiveAttempt(key: string): Promise<AttemptWindow | null> {
    const attempt = await this.prisma.loginRateLimit.findUnique({
      where: { key },
      select: {
        count: true,
        resetAt: true,
      },
    });

    if (!attempt) {
      return null;
    }

    if (attempt.resetAt.getTime() <= Date.now()) {
      await this.prisma.loginRateLimit
        .delete({
          where: { key },
        })
        .catch(() => undefined);
      return null;
    }

    return attempt;
  }
}
