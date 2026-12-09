import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { PlaceCopartBidDto } from './place-copart-bid.dto';

const ACCOUNT_ID = '3f0f8a52-3f6c-4a0e-9a1a-1f6f0f8a523f';
const VEHICLE_ID = '8a52f0f8-6c4a-4e9a-8a1a-0f8a523f6c4a';

async function validatePayload(payload: Record<string, unknown>) {
  const dto = plainToInstance(PlaceCopartBidDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return { dto, errors: errors.map((error) => error.property).sort() };
}

describe('PlaceCopartBidDto', () => {
  it('accepts a fully populated bid', async () => {
    const { dto, errors } = await validatePayload({
      accountId: ACCOUNT_ID,
      vehicleId: VEHICLE_ID,
      lotNumber: '12345678',
      amount: 250,
    });

    expect(errors).toEqual([]);
    expect(dto).toBeInstanceOf(PlaceCopartBidDto);
    expect(dto.amount).toBe(250);
  });

  it('requires valid UUIDs for the account and vehicle', async () => {
    const { errors } = await validatePayload({
      accountId: 'not-a-uuid',
      vehicleId: '123',
      amount: 250,
    });

    expect(errors).toEqual(['accountId', 'vehicleId']);
  });

  it('requires a positive numeric amount', async () => {
    const base = { accountId: ACCOUNT_ID, vehicleId: VEHICLE_ID };

    expect((await validatePayload({ ...base, amount: 0 })).errors).toEqual(['amount']);
    expect((await validatePayload({ ...base, amount: -5 })).errors).toEqual(['amount']);
    expect((await validatePayload({ ...base, amount: 'abc' })).errors).toEqual(['amount']);
    expect((await validatePayload({ ...base })).errors).toEqual(['amount']);
  });

  it('coerces a numeric string amount', async () => {
    const { dto, errors } = await validatePayload({
      accountId: ACCOUNT_ID,
      vehicleId: VEHICLE_ID,
      amount: '150.5',
    });

    expect(errors).toEqual([]);
    expect(dto.amount).toBe(150.5);
  });

  it('rejects unknown fields and keeps the lot number optional', async () => {
    const withExtra = await validatePayload({
      accountId: ACCOUNT_ID,
      vehicleId: VEHICLE_ID,
      amount: 10,
      unexpected: true,
    });
    expect(withExtra.errors).toEqual(['unexpected']);

    const withoutLot = await validatePayload({
      accountId: ACCOUNT_ID,
      vehicleId: VEHICLE_ID,
      amount: 10,
    });
    expect(withoutLot.errors).toEqual([]);
  });
});
