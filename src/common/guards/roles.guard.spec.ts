import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ROLES_KEY } from '../decorators/roles.decorator';
import { Role } from '../enums/role.enum';

import { RolesGuard } from './roles.guard';

const createContext = (request: Record<string, unknown>): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => class TestClass {},
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('RolesGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  it('allows routes with no required roles', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    expect(guard.canActivate(createContext({}))).toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, expect.any(Array));
  });

  it('allows routes with an empty role list', () => {
    reflector.getAllAndOverride.mockReturnValue([]);

    expect(guard.canActivate(createContext({}))).toBe(true);
  });

  it('allows a user whose role is required', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.ADMIN, Role.BROKER]);

    expect(guard.canActivate(createContext({ user: { id: 'broker-1', role: Role.BROKER } }))).toBe(
      true,
    );
  });

  it('blocks a user whose role is not required', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.ADMIN]);

    expect(guard.canActivate(createContext({ user: { id: 'dealer-1', role: Role.DEALER } }))).toBe(
      false,
    );
  });

  it('blocks requests without a user when roles are required', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.ADMIN]);

    expect(guard.canActivate(createContext({}))).toBe(false);
  });
});
