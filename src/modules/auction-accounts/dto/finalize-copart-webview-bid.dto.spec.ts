import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { FinalizeCopartWebviewBidDto } from './finalize-copart-webview-bid.dto';

const ACCOUNT_ID = '3f0f8a52-3f6c-4a0e-9a1a-1f6f0f8a523f';

async function validatePayload(payload: Record<string, unknown>) {
  const dto = plainToInstance(FinalizeCopartWebviewBidDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return { dto, errors: errors.map((error) => error.property).sort() };
}

describe('FinalizeCopartWebviewBidDto', () => {
  const base = { accountId: ACCOUNT_ID, lotNumber: '12345678' };

  it('accepts a minimal payload', async () => {
    const { errors } = await validatePayload({ ...base, amount: 0 });

    expect(errors).toEqual([]);
  });

  it('allows a zero amount but rejects negatives', async () => {
    expect((await validatePayload({ ...base, amount: 0 })).errors).toEqual([]);
    expect((await validatePayload({ ...base, amount: -0.01 })).errors).toEqual(['amount']);
  });

  it('limits the amount to two decimal places', async () => {
    const { dto, errors } = await validatePayload({ ...base, amount: '1234.56' });

    expect(errors).toEqual([]);
    expect(dto.amount).toBe(1234.56);
    expect((await validatePayload({ ...base, amount: '1.234' })).errors).toEqual(['amount']);
  });

  it('requires a lot number and a valid account id', async () => {
    expect((await validatePayload({ accountId: ACCOUNT_ID, amount: 10 })).errors).toEqual([
      'lotNumber',
    ]);
    expect((await validatePayload({ lotNumber: '1', amount: 10 })).errors).toEqual(['accountId']);
  });

  it('only accepts https target URLs', async () => {
    expect(
      (await validatePayload({ ...base, amount: 10, targetUrl: 'https://copart.com/lot/1' }))
        .errors,
    ).toEqual([]);
    expect(
      (await validatePayload({ ...base, amount: 10, targetUrl: 'http://copart.com/lot/1' })).errors,
    ).toEqual(['targetUrl']);
    expect((await validatePayload({ ...base, amount: 10, targetUrl: 'not-a-url' })).errors).toEqual(
      ['targetUrl'],
    );
  });

  it('rejects an invalid optional vehicle id when provided', async () => {
    expect((await validatePayload({ ...base, amount: 10, vehicleId: 'nope' })).errors).toEqual([
      'vehicleId',
    ]);
  });
});
