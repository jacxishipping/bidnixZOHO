import { BadRequestException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';

const RECOVERY_CODE_COUNT = 8;

@Injectable()
export class MfaService {
  private readonly encryptionKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    config: AppConfigService,
  ) {
    this.encryptionKey = createHash('sha256')
      .update(`mfa:${config.auctionCredentialsEncryptionKey}`)
      .digest();
  }

  async startSetup(userId: string, email: string) {
    const { generateSecret, generateURI } = this.getOtplib();
    const secret = generateSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaPendingSecret: this.encrypt(secret) },
    });

    return {
      manualKey: secret,
      otpauthUrl: generateURI({ secret, issuer: 'JX Bidding', label: email }),
    };
  }

  async confirmSetup(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mfaPendingSecret: true },
    });
    if (!user?.mfaPendingSecret) {
      throw new BadRequestException('Start MFA setup before confirming it');
    }

    const secret = this.decrypt(user.mfaPendingSecret);
    if (!this.isValidCode(secret, code)) {
      throw new BadRequestException('Invalid authenticator code');
    }

    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
      randomBytes(5).toString('hex').toUpperCase(),
    );
    const recoveryCodeHashes = await Promise.all(
      recoveryCodes.map((recoveryCode) => bcrypt.hash(recoveryCode, 10)),
    );
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaSecret: user.mfaPendingSecret,
        mfaPendingSecret: null,
        mfaEnabledAt: new Date(),
        mfaRecoveryCodeHashes: recoveryCodeHashes,
      },
    });

    return { recoveryCodes };
  }

  async disable(userId: string, code: string) {
    const valid = await this.verifyUserCode(userId, code);
    if (!valid) throw new BadRequestException('Invalid authenticator or recovery code');

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaSecret: null,
        mfaPendingSecret: null,
        mfaEnabledAt: null,
        mfaRecoveryCodeHashes: [],
      },
    });
  }

  async verifyUserCode(userId: string, code: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mfaSecret: true, mfaRecoveryCodeHashes: true },
    });
    if (!user?.mfaSecret) return false;

    const normalizedCode = code.trim().replace(/\s/g, '');
    if (this.isValidCode(this.decrypt(user.mfaSecret), normalizedCode)) return true;

    const matchedIndex = await this.findRecoveryCode(user.mfaRecoveryCodeHashes, normalizedCode);
    if (matchedIndex < 0) return false;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaRecoveryCodeHashes: user.mfaRecoveryCodeHashes.filter(
          (_, index) => index !== matchedIndex,
        ),
      },
    });
    return true;
  }

  private isValidCode(secret: string, code: string) {
    return Boolean(this.getOtplib().verifySync({ token: code, secret }).valid);
  }

  private getOtplib(): {
    generateSecret: () => string;
    generateURI: (options: { secret: string; issuer: string; label: string }) => string;
    verifySync: (options: { token: string; secret: string }) => { valid: boolean };
  } {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('otplib');
  }

  private async findRecoveryCode(hashes: string[], code: string) {
    for (let index = 0; index < hashes.length; index += 1) {
      if (await bcrypt.compare(code, hashes[index])) return index;
    }
    return -1;
  }

  private encrypt(value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return `${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${ciphertext.toString('base64')}`;
  }

  private decrypt(value: string) {
    const [ivBase64, tagBase64, ciphertextBase64] = value.split(':');
    if (!ivBase64 || !tagBase64 || !ciphertextBase64) throw new Error('Invalid MFA secret');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      Buffer.from(ivBase64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagBase64, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextBase64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }
}
