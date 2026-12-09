import { NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';

import { PrismaService } from '../database/prisma.service';

import { RefreshTokenService } from './refresh-token.service';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const future = () => new Date(Date.now() + 60_000);
const past = () => new Date(Date.now() - 60_000);

const mockTx = {
  refreshToken: {
    updateMany: jest.fn(),
    create: jest.fn(),
  },
};

const mockPrisma = {
  refreshToken: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    updateMany: jest.fn(),
  },
  $transaction: jest.fn(),
};

const existingSession = {
  id: 'session-1',
  userId: 'user-1',
  revokedAt: null,
  expiresAt: future(),
  ipAddress: '1.1.1.1',
  userAgent: 'agent',
  impersonatedByUserId: 'admin-1',
  supportReason: 'support',
};

describe('RefreshTokenService', () => {
  let service: RefreshTokenService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.refreshToken.create.mockResolvedValue({ id: 'session-1' });
    mockPrisma.refreshToken.findUnique.mockResolvedValue(null);
    mockPrisma.refreshToken.findMany.mockResolvedValue([]);
    mockPrisma.refreshToken.findFirst.mockResolvedValue(null);
    mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    mockTx.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    mockTx.refreshToken.create.mockResolvedValue({ id: 'session-2' });
    mockPrisma.$transaction.mockImplementation(
      (callback: (tx: typeof mockTx) => Promise<unknown>) => callback(mockTx),
    );
    service = new RefreshTokenService(mockPrisma as unknown as PrismaService);
  });

  describe('createToken', () => {
    it('stores only a hash of the token with a 30-day expiry and metadata', async () => {
      const { rawToken, session } = await service.createToken('user-1', {
        clientIp: '10.0.0.1',
        userAgent: 'u'.repeat(600),
        impersonatedByUserId: 'admin-1',
        supportReason: 's'.repeat(300),
      });

      expect(rawToken).toMatch(/^[0-9a-f]{96}$/);
      expect(session).toEqual({ id: 'session-1' });

      const data = mockPrisma.refreshToken.create.mock.calls[0][0].data;
      expect(data.tokenHash).toBe(hash(rawToken));
      expect(data.tokenHash).not.toBe(rawToken);
      expect(data.userId).toBe('user-1');
      expect(data.ipAddress).toBe('10.0.0.1');
      expect(data.userAgent).toHaveLength(512);
      expect(data.supportReason).toHaveLength(240);
      expect(data.impersonatedByUserId).toBe('admin-1');

      const lifetime = data.expiresAt.getTime() - Date.now();
      expect(lifetime).toBeGreaterThan(29.9 * 24 * 60 * 60 * 1000);
      expect(lifetime).toBeLessThanOrEqual(30 * 24 * 60 * 60 * 1000);
    });

    it('stores null for absent metadata', async () => {
      await service.createToken('user-1');

      const data = mockPrisma.refreshToken.create.mock.calls[0][0].data;
      expect(data.ipAddress).toBeUndefined();
      expect(data.userAgent).toBeNull();
      expect(data.impersonatedByUserId).toBeNull();
      expect(data.supportReason).toBeNull();
    });

    it('revokes tokens beyond the ten most recent', async () => {
      mockPrisma.refreshToken.findMany.mockResolvedValue(
        Array.from({ length: 12 }, (_, index) => ({ id: `token-${index}` })),
      );

      await service.createToken('user-1');

      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['token-10', 'token-11'] } },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('keeps every token when at the ten-token limit', async () => {
      mockPrisma.refreshToken.findMany.mockResolvedValue(
        Array.from({ length: 10 }, (_, index) => ({ id: `token-${index}` })),
      );

      await service.createToken('user-1');

      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('rotateToken', () => {
    it('returns null for an unknown token', async () => {
      await expect(service.rotateToken('unknown')).resolves.toBeNull();

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('revokes every session when a rotated token is reused', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue({
        ...existingSession,
        revokedAt: new Date(),
      });
      mockPrisma.refreshToken.findMany.mockResolvedValue([
        { id: 'other', userId: 'user-1', ipAddress: null, userAgent: null },
      ]);

      await expect(service.rotateToken('stolen')).resolves.toBeNull();

      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('returns null for an expired token without revoking other sessions', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue({
        ...existingSession,
        expiresAt: past(),
      });

      await expect(service.rotateToken('expired')).resolves.toBeNull();

      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('rotates a valid token atomically', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue(existingSession);

      const result = await service.rotateToken('old-raw');

      expect(result?.userId).toBe('user-1');
      expect(result?.newToken).toMatch(/^[0-9a-f]{96}$/);
      expect(result?.newToken).not.toBe('old-raw');
      expect(result?.session).toEqual({ id: 'session-2' });

      expect(mockTx.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: hash('old-raw'), revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });

      const data = mockTx.refreshToken.create.mock.calls[0][0].data;
      expect(data.tokenHash).toBe(hash(result!.newToken));
      expect(data.userId).toBe('user-1');
      expect(data.ipAddress).toBe('1.1.1.1');
      expect(data.userAgent).toBe('agent');
      expect(data.impersonatedByUserId).toBe('admin-1');
      expect(data.supportReason).toBe('support');
      expect(data.lastUsedAt).toBeInstanceOf(Date);
    });

    it('prefers the metadata supplied with the rotation', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue(existingSession);

      await service.rotateToken('old-raw', {
        clientIp: '2.2.2.2',
        userAgent: 'new-agent',
        impersonatedByUserId: 'admin-2',
        supportReason: 'new reason',
      });

      const data = mockTx.refreshToken.create.mock.calls[0][0].data;
      expect(data.ipAddress).toBe('2.2.2.2');
      expect(data.userAgent).toBe('new-agent');
      expect(data.impersonatedByUserId).toBe('admin-2');
      expect(data.supportReason).toBe('new reason');
    });

    it('revokes every session when a concurrent rotation wins', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue(existingSession);
      mockTx.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.rotateToken('old-raw')).resolves.toBeNull();

      expect(mockTx.refreshToken.create).not.toHaveBeenCalled();
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('revokeToken', () => {
    it.each([
      ['unknown', null],
      ['revoked', { ...existingSession, revokedAt: new Date() }],
      ['expired', { ...existingSession, expiresAt: past() }],
    ])('returns null for a %s token', async (_label, stored) => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue(stored);

      await expect(service.revokeToken('raw')).resolves.toBeNull();
      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('revokes the session and returns its details', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue({
        ...existingSession,
        ipAddress: '1.1.1.1',
        userAgent: 'agent',
      });

      await expect(service.revokeToken('raw')).resolves.toEqual({
        id: 'session-1',
        userId: 'user-1',
        ipAddress: '1.1.1.1',
        userAgent: 'agent',
      });
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: hash('raw'), revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('revokeAllForUser', () => {
    it('revokes and returns every active session', async () => {
      const sessions = [
        { id: 'session-1', userId: 'user-1', ipAddress: null, userAgent: null },
        { id: 'session-2', userId: 'user-1', ipAddress: '1.1.1.1', userAgent: 'agent' },
      ];
      mockPrisma.refreshToken.findMany.mockResolvedValue(sessions);

      await expect(service.revokeAllForUser('user-1')).resolves.toEqual(sessions);
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('listSessionsForUser', () => {
    it('lists only active, unexpired sessions newest first', async () => {
      await service.listSessionsForUser('user-1');

      expect(mockPrisma.refreshToken.findMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          revokedAt: null,
          expiresAt: { gt: expect.any(Date) },
        },
        orderBy: { createdAt: 'desc' },
        select: expect.any(Object),
      });
    });
  });

  describe('revokeSessionForUser', () => {
    it('rejects a session that does not belong to the user', async () => {
      await expect(service.revokeSessionForUser('user-1', 'session-9')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('revokes the matching session', async () => {
      const session = { id: 'session-1', userId: 'user-1', ipAddress: null, userAgent: null };
      mockPrisma.refreshToken.findFirst.mockResolvedValue(session);

      await expect(service.revokeSessionForUser('user-1', 'session-1')).resolves.toEqual(session);
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'session-1', userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });
});
