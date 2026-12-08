import { BidStatus } from '@prisma/client';

import {
  buildCopartSaleTitle,
  buildTodaysAuctionLabel,
  buildVehicleDescription,
  determineTodaysAuctionState,
  formatCopartSaleDate,
  mapBidStatus,
  parseCurrency,
  parseDate,
  parseInteger,
  parseLotNumber,
  parsePaymentStatus,
} from './copart-parsing';

describe('copart-parsing', () => {
  it('parses lot numbers only when they have at least six digits', () => {
    expect(parseLotNumber('Lot #12345678 - sedan')).toBe('12345678');
    expect(parseLotNumber('12345')).toBeNull();
    expect(parseLotNumber(undefined)).toBeNull();
  });

  it('parses currency amounts and ignores text without a dollar amount', () => {
    expect(parseCurrency('Current bid: $12,345.67')).toBe(12345.67);
    expect(parseCurrency('$ 900')).toBe(900);
    expect(parseCurrency('no price')).toBeNull();
    expect(parseCurrency(undefined)).toBeNull();
  });

  it('parses the first integer', () => {
    expect(parseInteger('123 mi')).toBe(123);
    expect(parseInteger('none')).toBeNull();
  });

  it('normalizes dates to ISO and rejects future placeholders', () => {
    expect(parseDate('2099-01-02')).toBe(new Date('2099-01-02').toISOString());
    expect(parseDate('Future')).toBeNull();
    expect(parseDate('not a date')).toBeNull();
  });

  it('maps bid status text to the bid status enum', () => {
    expect(mapBidStatus('You have been OUTBID')).toBe(BidStatus.outbid);
    expect(mapBidStatus('Won')).toBe(BidStatus.won);
    expect(mapBidStatus('Lost')).toBe(BidStatus.lost);
    expect(mapBidStatus('Winning bid')).toBe(BidStatus.submitted);
    expect(mapBidStatus('current bid $100')).toBe(BidStatus.submitted);
    expect(mapBidStatus(undefined)).toBe(BidStatus.pending);
  });

  it('strips the amount from a payment status label', () => {
    expect(parsePaymentStatus('Paid $1,200.00')).toBe('Paid');
    expect(parsePaymentStatus('$45')).toBeNull();
    expect(parsePaymentStatus(undefined)).toBeNull();
  });

  it('joins vehicle description segments and skips empty ones', () => {
    expect(
      buildVehicleDescription({
        location: 'CA - Los Angeles',
        titleCode: 'CLEAN',
        damage: undefined,
        bidStatus: 'Won',
      }),
    ).toBe('Location: CA - Los Angeles | Title: CLEAN | Bid: Won');
    expect(buildVehicleDescription({})).toBeNull();
  });

  it('builds the sale title from vehicle name and sale details', () => {
    expect(
      buildCopartSaleTitle({
        year: 2019,
        make: 'Toyota',
        model: 'Camry',
        auctionDate: '2026-03-04T15:00:00.000Z',
        location: 'CA - Los Angeles',
      }),
    ).toBe('2019 Toyota Camry | Sale Mar 04, 2026 | CA - Los Angeles');

    expect(buildCopartSaleTitle({ location: 'TX - Dallas' })).toBe('TX - Dallas');
    expect(buildCopartSaleTitle({ year: 2020 })).toBe('2020');
    expect(buildCopartSaleTitle({})).toBeNull();
  });

  it('formats sale dates and falls back to the raw value', () => {
    expect(formatCopartSaleDate('2026-03-04T15:00:00.000Z')).toBe('Mar 04, 2026');
    expect(formatCopartSaleDate(' soon ')).toBe('soon');
  });

  it('derives the auction label from structured values before free text', () => {
    expect(
      buildTodaysAuctionLabel({
        Year: '2020',
        Make: 'Ford',
        Model: 'F-150',
        Vehicle: 'Ignored when the structured parts exist',
      }),
    ).toBe('2020 Ford F-150');
    expect(buildTodaysAuctionLabel({ Vehicle: '2018 Honda Civic' })).toBe('2018 Honda Civic');
    expect(buildTodaysAuctionLabel({})).toBeNull();
  });

  it('classifies the live auction state from page text', () => {
    expect(determineTodaysAuctionState('LIVE RIGHT NOW')).toBe('live-now');
    expect(determineTodaysAuctionState('Starts later today at 10:30 am')).toBe('later-today');
    expect(determineTodaysAuctionState('10:30 PST')).toBe('later-today');
    expect(determineTodaysAuctionState('')).toBe('unknown');
    expect(determineTodaysAuctionState('complete')).toBe('unknown');
  });
});
