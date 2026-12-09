import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';

import { Role } from '../enums/role.enum';

import { DealerOnlyGuard } from './dealer-only.guard';

const createContext = (request: Record<string, unknown>): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('DealerOnlyGuard', () => {
  const guard = new DealerOnlyGuard();

  it('rejects unauthenticated requests', () => {
    expect(() => guard.canActivate(createContext({}))).toThrow(UnauthorizedException);
  });

  it.each([Role.ADMIN, Role.BROKER, Role.CUSTOMER])('rejects the %s role', (role) => {
    expect(() => guard.canActivate(createContext({ user: { id: 'user-1', role } }))).toThrow(
      ForbiddenException,
    );
  });

  it('allows dealers', () => {
    expect(guard.canActivate(createContext({ user: { id: 'dealer-1', role: Role.DEALER } }))).toBe(
      true,
    );
  });
});
