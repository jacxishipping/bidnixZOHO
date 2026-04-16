import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

export interface AuditLogInput {
  actorUserId?: string;
  actorRole?: 'admin' | 'dealer' | 'broker' | 'customer';
  brokerCode?: string;
  method: string;
  path: string;
  resource?: string;
  action?: string;
  dealerId?: string;
  entityId?: string;
  success: boolean;
  statusCode?: number;
  errorMessage?: string;
  ipAddress?: string;
  userAgent?: string;
  requestData?: Prisma.InputJsonValue;
  responseData?: Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async write(entry: AuditLogInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: entry.actorUserId,
          actorRole: entry.actorRole,
          brokerCode: entry.brokerCode,
          method: entry.method,
          path: entry.path,
          resource: entry.resource,
          action: entry.action,
          dealerId: entry.dealerId,
          entityId: entry.entityId,
          success: entry.success,
          statusCode: entry.statusCode,
          errorMessage: entry.errorMessage,
          ipAddress: entry.ipAddress,
          userAgent: entry.userAgent,
          requestData: entry.requestData,
          responseData: entry.responseData,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown audit write failure';
      this.logger.error(`Audit write failed: ${message}`);
    }
  }
}
