import * as bcrypt from 'bcrypt';

import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';
import { AuthService } from '../../auth/auth.service';

import { ProfileService } from './profile.service';

describe('ProfileService', () => {
  let prisma: {
    user: { findUnique: jest.Mock };
    $transaction: jest.Mock;
  };
  let authService: { revokeAllSessions: jest.Mock };
  let service: ProfileService;

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
      $transaction: jest.fn(),
    };

    authService = {
      revokeAllSessions: jest.fn().mockResolvedValue(undefined),
    };

    service = new ProfileService(
      prisma as unknown as PrismaService,
      authService as unknown as AuthService,
    );
  });

  it('revokes all sessions after a successful password change', async () => {
    const currentPasswordHash = await bcrypt.hash('CurrentPassword123', 10);

    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: 'user-1',
        name: 'User Example',
        email: 'user@example.com',
        password: currentPasswordHash,
      })
      .mockResolvedValueOnce({
        id: 'user-1',
        name: 'User Example',
        email: 'user@example.com',
        role: 'admin',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      });

    prisma.$transaction.mockImplementation(
      async (callback: (transaction: { user: { update: jest.Mock } }) => Promise<void>) => {
        const transaction = {
          user: { update: jest.fn().mockResolvedValue(undefined) },
        };

        await callback(transaction);
      },
    );

    await service.updateCurrentProfile(
      { id: 'user-1', email: 'user@example.com', role: Role.ADMIN },
      { currentPassword: 'CurrentPassword123', newPassword: 'NextPassword123' },
    );

    expect(authService.revokeAllSessions).toHaveBeenCalledWith('user-1');
  });
});
