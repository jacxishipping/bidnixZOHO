import { CopartPageRow } from '../auction-accounts.service';

import { buildCopartSaleListResult } from './copart-sale-list';

function row(overrides: Partial<CopartPageRow> = {}): CopartPageRow {
  return {
    values: {},
    primaryUrl: null,
    normalized: {},
    ...overrides,
  };
}

describe('buildCopartSaleListResult', () => {
  it('maps normalized Copart fields into sale-list lots', () => {
    const result = buildCopartSaleListResult(
      [
        row({
          normalized: {
            lotNumber: '74029845',
            location: 'CA - LOS ANGELES',
            titleCode: 'CLEAN',
            year: 2019,
            make: 'HONDA',
            model: 'ACCORD',
            odometer: '51,000 mi',
            currentBid: 4200,
            estimatedValue: 15000,
            imageUrl: 'https://example.com/lot.jpg',
          },
          values: { 'Sale Name': 'LANE A', Damage: 'FRONT END' },
        }),
      ],
      'Sale List Extract',
    );

    expect(result.details.title).toBe('Sale List Extract');
    expect(result.rowCount).toBe(1);
    expect(result.lots[0]).toEqual(
      expect.objectContaining({
        lotNumber: '74029845',
        location: 'CA - LOS ANGELES',
        titleCode: 'CLEAN',
        year: 2019,
        make: 'HONDA',
        model: 'ACCORD',
        odometer: '51,000 mi',
        currentBid: 4200,
        estimatedValue: 15000,
        damage: 'FRONT END',
        saleName: 'LANE A',
        imageUrl: 'https://example.com/lot.jpg',
        sourceUrl: 'https://www.copart.com/lot/74029845',
      }),
    );
    expect(result.lots[0].aiReview).toBeDefined();
  });

  it('falls back to raw table values and dollar-formatted numbers', () => {
    const result = buildCopartSaleListResult(
      [
        row({
          values: {
            'Lot #': '74029845',
            'Current Bid': '$1,234',
            'Est. Retail Value': '$9,876',
            Year: '2015',
            Make: 'TOYOTA',
            Model: 'CAMRY',
          },
        }),
      ],
      null,
    );

    expect(result.details.title).toBe('Copart Sale List');
    expect(result.lots[0]).toEqual(
      expect.objectContaining({
        lotNumber: '74029845',
        currentBid: 1234,
        estimatedValue: 9876,
        year: 2015,
        make: 'TOYOTA',
        model: 'CAMRY',
      }),
    );
  });

  it('drops rows that have no numeric lot number', () => {
    const result = buildCopartSaleListResult(
      [row({ values: { 'Lot #': 'N/A' } }), row({ values: { 'Lot #': '74029845' } })],
      null,
    );

    expect(result.rowCount).toBe(1);
    expect(result.lots.map((lot) => lot.lotNumber)).toEqual(['74029845']);
  });

  it('keeps the duplicate lot row with the most populated fields', () => {
    const result = buildCopartSaleListResult(
      [
        row({ values: { 'Lot #': '74029845' } }),
        row({
          values: { 'Lot #': '74029845', Make: 'HONDA', Model: 'CIVIC', Damage: 'REAR END' },
        }),
      ],
      null,
    );

    expect(result.rowCount).toBe(1);
    expect(result.lots[0]).toEqual(
      expect.objectContaining({ make: 'HONDA', model: 'CIVIC', damage: 'REAR END' }),
    );
  });

  it('prefers the normalized lot number over the table columns', () => {
    const result = buildCopartSaleListResult(
      [row({ normalized: { lotNumber: '74029845' }, values: { 'Lot #': '11111111' } })],
      null,
    );

    expect(result.lots[0].lotNumber).toBe('74029845');
  });

  it('returns an empty result for an empty page', () => {
    const result = buildCopartSaleListResult([], 'Empty Page');

    expect(result.rowCount).toBe(0);
    expect(result.lots).toEqual([]);
    expect(result.rows).toEqual([]);
    expect(result.details.title).toBe('Empty Page');
  });
});
