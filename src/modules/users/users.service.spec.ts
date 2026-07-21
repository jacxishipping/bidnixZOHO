import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';

import { UsersService } from './users.service';

describe('UsersService', () => {
  const createService = (overrides?: {
    existingUser?: Record<string, unknown>;
    adminCount?: number;
  }) => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(
          overrides?.existingUser ?? {
            id: 'customer-user-1',
            email: 'customer@example.com',
            role: Role.CUSTOMER,
            ownedDealers: [],
            brokerProfile: null,
            customerProfile: { id: 'customer-1' },
          },
        ),
        update: jest.fn().mockResolvedValue({
          id: 'customer-user-1',
          name: 'Customer One',
          email: 'customer@example.com',
          role: Role.CUSTOMER,
          emailVerifiedAt: new Date(),
          createdAt: new Date(),
        }),
        count: jest.fn().mockResolvedValue(overrides?.adminCount ?? 2),
      },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(async (callback: (tx: typeof prisma) => unknown) =>
      callback(prisma),
    );
    const authService = { issueEmailVerificationForUser: jest.fn() };
    const activityService = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new UsersService(
      prisma as unknown as PrismaService,
      authService as never,
      activityService as never,
    );

    return { prisma, authService, activityService, service };
  };

  it('revokes active sessions and records an audit event when an admin resets a password', async () => {
    const { prisma, activityService, service } = createService();

    await service.update(
      'customer-user-1',
      { password: 'new-password-123' },
      { id: 'admin-user-1', email: 'admin@example.com', role: Role.ADMIN },
    );

    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'customer-user-1', revokedAt: null },
      }),
    );
    expect(activityService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'admin-user-1',
        metadata: expect.objectContaining({ sessionsRevoked: true }),
      }),
    );
  });

  it('issues verification email after an administrator changes a user email', async () => {
    const { prisma, authService, service } = createService();
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: 'customer-user-1',
        email: 'customer@example.com',
        role: Role.CUSTOMER,
        ownedDealers: [],
        brokerProfile: null,
        customerProfile: { id: 'customer-1' },
      })
      .mockResolvedValueOnce(null);
    prisma.user.update.mockResolvedValue({
      id: 'customer-user-1',
      name: 'Customer One',
      email: 'new-customer@example.com',
      role: Role.CUSTOMER,
      emailVerifiedAt: null,
      createdAt: new Date(),
    });

    await service.update(
      'customer-user-1',
      { email: 'new-customer@example.com' },
      { id: 'admin-user-1', email: 'admin@example.com', role: Role.ADMIN },
    );

    expect(authService.issueEmailVerificationForUser).toHaveBeenCalledWith('customer-user-1', true);
  });

  it('does not allow an administrator to change their own role through user management', async () => {
    const { service } = createService();

    await expect(
      service.update(
        'admin-user-1',
        { role: Role.DEALER },
        { id: 'admin-user-1', email: 'admin@example.com', role: Role.ADMIN },
      ),
    ).rejects.toThrow('Use your profile security settings');
  });

  it('does not allow demoting the final administrator', async () => {
    const { service } = createService({
      adminCount: 1,
      existingUser: {
        id: 'admin-user-2',
        email: 'second-admin@example.com',
        role: Role.ADMIN,
        ownedDealers: [],
        brokerProfile: null,
        customerProfile: null,
      },
    });

    await expect(
      service.update(
        'admin-user-2',
        { role: Role.DEALER },
        { id: 'admin-user-1', email: 'admin@example.com', role: Role.ADMIN },
      ),
    ).rejects.toThrow('At least one administrator account must remain active');
  });
});
