import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { Role } from '../enums/role.enum';
import { AuthUser } from '../interfaces/auth-user.interface';

@Injectable()
export class DealerOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();

    if (!request.user) {
      throw new UnauthorizedException('Authentication required');
    }

    if (request.user.role !== Role.DEALER) {
      throw new ForbiddenException('Dealer access only');
    }

    return true;
  }
}
