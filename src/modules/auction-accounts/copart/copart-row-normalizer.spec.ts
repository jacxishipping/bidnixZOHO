import { normalizeCopartRow } from './copart-row-normalizer';

const row = (
  values: Record<string, string>,
  extra: Partial<{
    primaryUrl: string | null;
    imageUrl: string | null;
    viewListUrl: string | null;
  }> = {},
) => ({
  values,
  primaryUrl: extra.primaryUrl ?? null,
  imageUrl: extra.imageUrl,
  viewListUrl: extra.viewListUrl,
});

describe('normalizeCopartRow', () => {
  it('normalizes my-bids rows and parses bid amounts', () => {
    const normalized = normalizeCopartRow(
      'my-bids',
      row(
        {
          'Lot #': '12345678',
          Year: '2019',
          Make: 'Honda',
          Model: 'Civic',
          Location: 'CA - Los Angeles',
          'Sale date': '01/05/2025',
          Odometer: '54,321 mi',
          'Title code': 'CLEAN',
          Damage: 'FRONT END',
          'Est. Retail value': '$12,500',
          'Bid status/Current bid': 'High bid $3,200',
          'My max bid': '$4,000',
        },
        { primaryUrl: 'https://copart.com/lot/12345678', imageUrl: 'https://img/1.jpg' },
      ),
    );

    expect(normalized).toMatchObject({
      lotNumber: '12345678',
      year: 2019,
      make: 'Honda',
      model: 'Civic',
      location: 'CA - Los Angeles',
      odometer: '54,321 mi',
      titleCode: 'CLEAN',
      damage: 'FRONT END',
      estimatedValue: 12500,
      currentBid: 3200,
      myMaxBid: 4000,
      sourceUrl: 'https://copart.com/lot/12345678',
      imageUrl: 'https://img/1.jpg',
    });
    expect(normalized.bidStatus).toEqual(expect.any(String));
    expect(typeof normalized.description).toBe('string');
  });

  it('normalizes lots-won rows and parses the invoice payment text', () => {
    const normalized = normalizeCopartRow(
      'lots-won',
      row({
        'Lot #': '87654321',
        Year: '2015',
        Make: 'Toyota',
        Model: 'Camry',
        Location: 'TX - Houston',
        VIN: '4T1BF1FK5FU000000',
        'Sale Date': '02/10/2025',
        'Doc Type': 'SALVAGE',
        Damage: 'REAR END',
        'Invoice Amount/Payment Status': 'Invoice $1,750 Paid',
      }),
    );

    expect(normalized).toMatchObject({
      lotNumber: '87654321',
      year: 2015,
      make: 'Toyota',
      model: 'Camry',
      vin: '4T1BF1FK5FU000000',
      titleCode: 'SALVAGE',
      damage: 'REAR END',
      invoiceAmount: 1750,
    });
    expect(normalized.paymentStatus).toEqual(expect.any(String));
    expect(typeof normalized.description).toBe('string');
  });

  it('normalizes todays-auctions rows with column aliases', () => {
    const normalized = normalizeCopartRow(
      'todays-auctions',
      row(
        {
          'Item #': '155555',
          Year: '2020',
          Make: 'Honda',
          Model: 'Accord',
          Conditions: 'Run & Drive',
          'Auction Lane': 'A',
          'Yard Number': '45',
          'Sale name': 'CA - Los Angeles',
          'Auction Date': '01/06/2025',
          'Sale time': '10:30 AM',
          Region: 'West',
          'Sale type': 'Salvage',
          'Current bid': '$900',
        },
        { primaryUrl: 'https://copart.com/sale', viewListUrl: 'https://copart.com/list' },
      ),
    );

    expect(normalized).toMatchObject({
      lotNumber: '155555',
      itemNumbers: '155555',
      condition: 'Run & Drive',
      lane: 'A',
      yardNumber: '45',
      location: 'CA - Los Angeles',
      saleName: 'CA - Los Angeles',
      rawSaleTime: '10:30 AM',
      region: 'West',
      saleType: 'Salvage',
      currentBid: 900,
      sourceUrl: 'https://copart.com/sale',
      viewListUrl: 'https://copart.com/list',
    });
    expect(typeof normalized.label).toBe('string');
    expect(typeof normalized.auctionState).toBe('string');
  });

  it('falls back to the combined row text for todays-auctions lot and bid', () => {
    const normalized = normalizeCopartRow(
      'todays-auctions',
      row({ 'Lot Info': 'LOT 777777', 'Sale Info': 'Bid $1,100' }),
    );

    expect(normalized.lotNumber).toBe('777777');
    expect(normalized.currentBid).toBe(1100);
  });

  it('normalizes sale-list rows using the primary URL as the lot fallback', () => {
    const normalized = normalizeCopartRow(
      'sale-list',
      row(
        {
          Year: '2008',
          Make: 'Ford',
          Model: 'F-150',
          'Lot Info': 'TX - Dallas',
          'Sale Info': '01/07/2025',
          Title: 'REBUILT',
          'Primary Damage': 'SIDE',
          'Retail Value': '$8,000',
          'Current Bid': '$1,250',
        },
        { primaryUrl: 'https://copart.com/lot/199999' },
      ),
    );

    expect(normalized).toMatchObject({
      lotNumber: '199999',
      year: 2008,
      make: 'Ford',
      model: 'F-150',
      location: 'TX - Dallas',
      titleCode: 'REBUILT',
      damage: 'SIDE',
      estimatedValue: 8000,
      currentBid: 1250,
      sourceUrl: 'https://copart.com/lot/199999',
    });
    expect(typeof normalized.description).toBe('string');
  });

  it('returns an empty record for unknown page keys', () => {
    expect(normalizeCopartRow('unknown-page', row({ 'Lot #': '1' }))).toEqual({});
  });
});
