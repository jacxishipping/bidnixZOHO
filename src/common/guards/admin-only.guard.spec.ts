import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';

import { Role } from '../enums/role.enum';

import { AdminOnlyGuard } from './admin-only.guard';

const createContext = (request: Record<string, unknown>): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('AdminOnlyGuard', () => {
  const guard = new AdminOnlyGuard();

  it('rejects unauthenticated requests', () => {
    expect(() => guard.canActivate(createContext({}))).toThrow(UnauthorizedException);
  });

  it.each([Role.DEALER, Role.BROKER, Role.CUSTOMER])('rejects the %s role', (role) => {
    expect(() => guard.canActivate(createContext({ user: { id: 'user-1', role } }))).toThrow(
      ForbiddenException,
    );
  });

  it('allows admins', () => {
    expect(guard.canActivate(createContext({ user: { id: 'admin-1', role: Role.ADMIN } }))).toBe(
      true,
    );
  });
});
