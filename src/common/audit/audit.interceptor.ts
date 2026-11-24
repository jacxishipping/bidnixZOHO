import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma, Role } from '@prisma/client';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

import { PrismaService } from '../../database/prisma.service';
import { AccessControlMetadata, ACCESS_CONTROL_KEY } from '../decorators/access-control.decorator';
import { AuthUser } from '../interfaces/auth-user.interface';

import { AuditService } from './audit.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly auditService: AuditService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<{
      method: string;
      path: string;
      originalUrl?: string;
      params: Record<string, string>;
      query: Record<string, unknown>;
      body: Record<string, unknown>;
      ip?: string;
      headers?: Record<string, string | undefined>;
      user?: AuthUser;
    }>();
    const res = context.switchToHttp().getResponse<{ statusCode?: number }>();

    if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
      return next.handle();
    }

    const meta = this.reflector.getAllAndOverride<AccessControlMetadata>(ACCESS_CONTROL_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const method = req.method.toUpperCase();
    const path = req.originalUrl ?? req.path;
    const isAuthRoute = /^\/api\/auth(\/|$)/i.test(path) || /^\/auth(\/|$)/i.test(path);
    const requestData = this.sanitize({
      params: req.params,
      query: req.query,
      body: req.body,
    }) as Prisma.InputJsonValue;

    // Resolve broker code for audit trail when actor is a broker
    const brokerCodePromise =
      req.user?.role === Role.broker
        ? this.prisma.broker
            .findUnique({ where: { userId: req.user.id }, select: { brokerCode: true } })
            .then((b) => b?.brokerCode ?? undefined)
            .catch(() => undefined)
        : Promise.resolve(undefined);

    return next.handle().pipe(
      tap({
        next: (result) => {
          void brokerCodePromise.then((brokerCode) => {
            void this.auditService.write({
              actorUserId: req.user?.id,
              actorRole: req.user?.role,
              brokerCode,
              method,
              path,
              resource: meta?.resource,
              action: meta?.action,
              dealerId: this.pickDealerId(req, result),
              entityId: this.pickEntityId(req, result),
              success: true,
              statusCode: res.statusCode,
              ipAddress: req.ip,
              userAgent: req.headers?.['user-agent'],
              requestData,
              responseData: isAuthRoute
                ? ({ redacted: true } as Prisma.InputJsonValue)
                : (this.sanitize(result) as Prisma.InputJsonValue),
            });
          });
        },
        error: (error: unknown) => {
          void brokerCodePromise.then((brokerCode) => {
            void this.auditService.write({
              actorUserId: req.user?.id,
              actorRole: req.user?.role,
              brokerCode,
              method,
              path,
              resource: meta?.resource,
              action: meta?.action,
              dealerId: this.pickDealerId(req),
              entityId: this.pickEntityId(req),
              success: false,
              statusCode: this.resolveStatusCode(error),
              errorMessage: this.resolveErrorMessage(error),
              ipAddress: req.ip,
              userAgent: req.headers?.['user-agent'],
              requestData,
            });
          });
        },
      }),
    );
  }

  private pickDealerId(
    req: {
      params: Record<string, string>;
      query: Record<string, unknown>;
      body: Record<string, unknown>;
    },
    result?: unknown,
  ): string | undefined {
    const resultRecord = this.toRecord(result);
    const dealerId =
      this.toString(req.body?.dealerId) ??
      this.toString(req.query?.dealerId) ??
      this.toString(resultRecord?.dealerId);

    return this.isUuid(dealerId) ? dealerId : undefined;
  }

  private pickEntityId(
    req: { params: Record<string, string> },
    result?: unknown,
  ): string | undefined {
    const resultRecord = this.toRecord(result);
    const entityId = this.toString(req.params?.id) ?? this.toString(resultRecord?.id);
    return this.isUuid(entityId) ? entityId : undefined;
  }

  private resolveStatusCode(error: unknown): number | undefined {
    if (error instanceof HttpException) {
      return error.getStatus();
    }
    return 500;
  }

  private resolveErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    return 'Unknown error';
  }

  private sanitize(value: unknown, depth = 0): unknown {
    if (value == null) return value;
    if (depth > 4) return '[TRUNCATED]';

    if (Array.isArray(value)) {
      return value.slice(0, 25).map((item) => this.sanitize(item, depth + 1));
    }

    if (typeof value === 'object') {
      const source = value as Record<string, unknown>;
      const target: Record<string, unknown> = {};

      for (const [key, fieldValue] of Object.entries(source)) {
        if (
          /password|token|secret|authorization|cookie|credential|apikey|api_key|accesstoken|refreshtoken|ssn|creditcard|cvv|encryptedtext|privatekey|manualkey|otpauthurl|recoverycodes|brokercode|customercode|mfacode|logoutcode|otp/i.test(
            key,
          )
        ) {
          target[key] = '[REDACTED]';
          continue;
        }
        target[key] = this.sanitize(fieldValue, depth + 1);
      }

      return target;
    }

    if (typeof value === 'string') {
      if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
        return '[REDACTED_JWT]';
      }
      if (value.length > 2000) {
        return `${value.slice(0, 2000)}...[TRUNCATED]`;
      }
    }

    return value;
  }

  private toRecord(value: unknown): Record<string, unknown> | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return undefined;
    }
    return value as Record<string, unknown>;
  }

  private toString(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value : undefined;
  }

  private isUuid(value?: string): boolean {
    if (!value) return false;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }
}
