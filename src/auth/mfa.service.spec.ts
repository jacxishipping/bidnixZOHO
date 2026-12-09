import { BadRequestException } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';

import { MfaService } from './mfa.service';

const mockVerifySync = jest.fn();

jest.mock('otplib', () => ({
  generateSecret: () => 'GENERATED-SECRET',
  generateURI: (options: { secret: string; issuer: string; label: string }) =>
    `otpauth://totp/${options.issuer}:${options.label}?secret=${options.secret}`,
  verifySync: (options: { token: string; secret: string }) => mockVerifySync(options),
}));

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

const config = {
  auctionCredentialsEncryptionKey: 'test-encryption-key',
} as AppConfigService;

const ENCRYPTED_SECRET_PATTERN = /^[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/;

describe('MfaService', () => {
  let service: MfaService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.user.update.mockResolvedValue({});
    mockVerifySync.mockReturnValue({ valid: false });
    service = new MfaService(mockPrisma as unknown as PrismaService, config);
  });

  describe('startSetup', () => {
    it('stores the pending secret encrypted and returns the manual key', async () => {
      const result = await service.startSetup('user-1', 'user@example.com');

      expect(result).toEqual({
        manualKey: 'GENERATED-SECRET',
        otpauthUrl: 'otpauth://totp/JX Bidding:user@example.com?secret=GENERATED-SECRET',
      });

      const stored = mockPrisma.user.update.mock.calls[0][0].data.mfaPendingSecret as string;
      expect(stored).not.toContain('GENERATED-SECRET');
      expect(stored).toMatch(ENCRYPTED_SECRET_PATTERN);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { mfaPendingSecret: stored },
      });
    });
  });

  describe('confirmSetup', () => {
    it('rejects confirmation without a pending secret', async () => {
      await expect(service.confirmSetup('user-1', '123456')).rejects.toThrow(
        new BadRequestException('Start MFA setup before confirming it'),
      );
    });

    it('rejects an invalid authenticator code', async () => {
      await service.startSetup('user-1', 'user@example.com');
      const pendingSecret = mockPrisma.user.update.mock.calls[0][0].data.mfaPendingSecret as string;
      mockPrisma.user.findUnique.mockResolvedValue({ mfaPendingSecret: pendingSecret });

      await expect(service.confirmSetup('user-1', '123456')).rejects.toThrow(
        new BadRequestException('Invalid authenticator code'),
      );
      expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('promotes the pending secret and returns hashed recovery codes', async () => {
      await service.startSetup('user-1', 'user@example.com');
      const pendingSecret = mockPrisma.user.update.mock.calls[0][0].data.mfaPendingSecret as string;
      mockPrisma.user.findUnique.mockResolvedValue({ mfaPendingSecret: pendingSecret });
      mockPrisma.user.update.mockClear();
      mockVerifySync.mockReturnValue({ valid: true });

      const { recoveryCodes } = await service.confirmSetup('user-1', '123456');

      expect(recoveryCodes).toHaveLength(8);
      expect(new Set(recoveryCodes).size).toBe(8);
      for (const code of recoveryCodes) {
        expect(code).toMatch(/^[0-9A-F]{10}$/);
      }

      const data = mockPrisma.user.update.mock.calls[0][0].data;
      expect(data.mfaSecret).toBe(pendingSecret);
      expect(data.mfaPendingSecret).toBeNull();
      expect(data.mfaEnabledAt).toBeInstanceOf(Date);
      expect(data.mfaRecoveryCodeHashes).toHaveLength(8);
      for (const hash of data.mfaRecoveryCodeHashes as string[]) {
        expect(hash).not.toBe('');
        expect(recoveryCodes).not.toContain(hash);
      }
    });
  });

  describe('disable', () => {
    it('rejects an invalid code without clearing MFA', async () => {
      await service.startSetup('user-1', 'user@example.com');
      const pendingSecret = mockPrisma.user.update.mock.calls[0][0].data.mfaPendingSecret as string;
      mockPrisma.user.findUnique.mockResolvedValue({
        mfaSecret: pendingSecret,
        mfaRecoveryCodeHashes: [],
      });

      await expect(service.disable('user-1', '000000')).rejects.toThrow(
        new BadRequestException('Invalid authenticator or recovery code'),
      );
      expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('clears every MFA field for a valid code', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        mfaSecret: 'a:b:c',
        mfaRecoveryCodeHashes: ['hash-1'],
      });
      jest.spyOn(service, 'verifyUserCode').mockResolvedValue(true);

      await service.disable('user-1', '123456');

      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          mfaSecret: null,
          mfaPendingSecret: null,
          mfaEnabledAt: null,
          mfaRecoveryCodeHashes: [],
        },
      });
    });
  });

  describe('verifyUserCode', () => {
    it('returns false when MFA is not enabled', async () => {
      await expect(service.verifyUserCode('user-1', '123456')).resolves.toBe(false);
    });

    it('accepts a valid authenticator code after removing spaces', async () => {
      await service.startSetup('user-1', 'user@example.com');
      const pendingSecret = mockPrisma.user.update.mock.calls[0][0].data.mfaPendingSecret as string;
      mockPrisma.user.findUnique.mockResolvedValue({
        mfaSecret: pendingSecret,
        mfaRecoveryCodeHashes: [],
      });
      mockVerifySync.mockReturnValue({ valid: true });

      await expect(service.verifyUserCode('user-1', ' 123 456 ')).resolves.toBe(true);
      expect(mockVerifySync).toHaveBeenCalledWith({
        token: '123456',
        secret: 'GENERATED-SECRET',
      });
    });

    it('consumes a matching recovery code', async () => {
      const bcrypt = jest.requireActual<typeof import('bcrypt')>('bcrypt');
      const recoveryHash = await bcrypt.hash('ABCDEF1234', 4);
      await service.startSetup('user-1', 'user@example.com');
      const pendingSecret = mockPrisma.user.update.mock.calls[0][0].data.mfaPendingSecret as string;
      mockPrisma.user.findUnique.mockResolvedValue({
        mfaSecret: pendingSecret,
        mfaRecoveryCodeHashes: [await bcrypt.hash('1111111111', 4), recoveryHash],
      });

      await expect(service.verifyUserCode('user-1', 'ABCDEF1234')).resolves.toBe(true);

      const data = mockPrisma.user.update.mock.calls[1][0].data;
      expect(data.mfaRecoveryCodeHashes).toHaveLength(1);
      expect(data.mfaRecoveryCodeHashes[0]).not.toBe(recoveryHash);
    });

    it('returns false when neither code matches', async () => {
      await service.startSetup('user-1', 'user@example.com');
      const pendingSecret = mockPrisma.user.update.mock.calls[0][0].data.mfaPendingSecret as string;
      mockPrisma.user.findUnique.mockResolvedValue({
        mfaSecret: pendingSecret,
        mfaRecoveryCodeHashes: [],
      });

      await expect(service.verifyUserCode('user-1', '000000')).resolves.toBe(false);
      expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('rejects a malformed stored secret', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        mfaSecret: 'not-encrypted',
        mfaRecoveryCodeHashes: [],
      });

      await expect(service.verifyUserCode('user-1', '123456')).rejects.toThrow(
        'Invalid MFA secret',
      );
    });
  });
});
