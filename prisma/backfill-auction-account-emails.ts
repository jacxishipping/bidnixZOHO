import 'dotenv/config';

import { PrismaClient } from '@prisma/client';
import { createDecipheriv, createHash } from 'crypto';

const prisma = new PrismaClient();
const rawKey = process.env.AUCTION_CREDENTIALS_ENCRYPTION_KEY;

if (!rawKey) {
  throw new Error('AUCTION_CREDENTIALS_ENCRYPTION_KEY environment variable is required');
}

const encryptionKey = createHash('sha256').update(rawKey).digest();

const decrypt = (payload: string): string => {
  const [ivB64, tagB64, encryptedB64] = payload.split(':');

  if (!ivB64 || !tagB64 || !encryptedB64) {
    throw new Error('Invalid encrypted payload format');
  }

  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedB64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
};

async function main() {
  const accounts = await prisma.auctionAccount.findMany({
    where: { deletedAt: null, normalizedEmail: null },
    select: { id: true, dealerId: true, platform: true, email: true },
    orderBy: { createdAt: 'asc' },
  });
  const seen = new Set<string>();
  let updated = 0;
  let duplicates = 0;
  let unreadable = 0;

  for (const account of accounts) {
    try {
      const normalizedEmail = decrypt(account.email).trim().toLowerCase();
      const identity = `${account.dealerId}:${account.platform}:${normalizedEmail}`;

      if (seen.has(identity)) {
        duplicates += 1;
        continue;
      }

      await prisma.auctionAccount.update({
        where: { id: account.id },
        data: { normalizedEmail },
      });
      seen.add(identity);
      updated += 1;
    } catch {
      unreadable += 1;
    }
  }

  console.log(`Normalized ${updated} auction account email identities.`);
  console.log(
    `Skipped ${duplicates} duplicate identities and ${unreadable} unreadable credentials.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
