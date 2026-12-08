import type { CopartPageRow } from '../auction-accounts.service';
import {
  buildTodaysAuctionLabel,
  buildVehicleDescription,
  determineTodaysAuctionState,
  mapBidStatus,
  parseCurrency,
  parseDate,
  parseInteger,
  parseLotNumber,
  parsePaymentStatus,
} from './copart-parsing';

export function normalizeCopartRow(
  pageKey: string,
  row: CopartPageRow,
): Record<string, string | number | string[] | null> {
  const values = row.values;

  if (pageKey === 'my-bids') {
    const bidStatusText = values['Bid status/Current bid'] ?? '';
    const myMaxBidText = values['My max bid'] ?? '';
    return {
      lotNumber: parseLotNumber(values['Lot #']),
      year: parseInteger(values['Year']),
      make: values['Make'] ?? null,
      model: values['Model'] ?? null,
      location: values['Location'] ?? null,
      auctionDate: parseDate(values['Sale date']),
      odometer: values['Odometer'] ?? null,
      titleCode: values['Title code'] ?? null,
      damage: values['Damage'] ?? null,
      estimatedValue: parseCurrency(values['Est. Retail value']),
      currentBid: parseCurrency(bidStatusText),
      bidStatus: mapBidStatus(bidStatusText),
      myMaxBid: parseCurrency(myMaxBidText),
      sourceUrl: row.primaryUrl,
      imageUrl: row.imageUrl ?? null,
      description: buildVehicleDescription({
        location: values['Location'],
        titleCode: values['Title code'],
        damage: values['Damage'],
        bidStatus: bidStatusText,
      }),
    };
  }

  if (pageKey === 'lots-won') {
    const paymentText = values['Invoice Amount/Payment Status'] ?? '';
    return {
      lotNumber: parseLotNumber(values['Lot #']),
      year: parseInteger(values['Year']),
      make: values['Make'] ?? null,
      model: values['Model'] ?? null,
      location: values['Location'] ?? null,
      vin: values['VIN'] ?? null,
      auctionDate: parseDate(values['Sale Date']),
      titleCode: values['Doc Type'] ?? null,
      damage: values['Damage'] ?? null,
      invoiceAmount: parseCurrency(paymentText),
      paymentStatus: parsePaymentStatus(paymentText),
      sourceUrl: row.primaryUrl,
      imageUrl: row.imageUrl ?? null,
      description: buildVehicleDescription({
        location: values['Location'],
        titleCode: values['Doc Type'],
        damage: values['Damage'],
        paymentStatus: paymentText,
      }),
    };
  }

  if (pageKey === 'todays-auctions') {
    const combinedText = Object.values(values).join(' | ');
    const condition = values['Conditions'] ?? values['Condition'] ?? values['Status'] ?? null;
    const lane = values['Lane'] ?? values['Auction Lane'] ?? null;
    const yardNumber = values['Yard number'] ?? values['Yard Number'] ?? values['Yard'] ?? null;
    const location = values['Location'] ?? values['Yard'] ?? values['Sale name'] ?? null;
    const label = buildTodaysAuctionLabel(values);

    return {
      lotNumber: parseLotNumber(
        values['Lot #'] ??
          values['Lot'] ??
          values['Item #'] ??
          values['Item'] ??
          values['Item Numbers'] ??
          values['Items'] ??
          combinedText,
      ),
      label,
      itemNumbers:
        values['Item #'] ?? values['Item'] ?? values['Item Numbers'] ?? values['Items'] ?? null,
      condition,
      lane,
      yardNumber,
      location,
      auctionDate: parseDate(
        values['Sale Date'] ??
          values['Auction Date'] ??
          values['Sale Time'] ??
          values['Sale time'] ??
          values['Time'],
      ),
      rawSaleTime:
        values['Sale time'] ??
        values['Sale Time'] ??
        values['Sale Date'] ??
        values['Auction Date'] ??
        values['Time'] ??
        null,
      saleName: values['Sale name'] ?? values['Location'] ?? values['Yard'] ?? null,
      region: values['Region'] ?? null,
      saleType: values['Sale type'] ?? null,
      saleHighlights: values['Sale highlights'] ?? null,
      currentBid: parseCurrency(
        values['Current Bid'] ?? values['Current bid'] ?? values['Bid'] ?? combinedText,
      ),
      sourceUrl: row.primaryUrl,
      viewListUrl: row.viewListUrl ?? null,
      imageUrl: row.imageUrl ?? null,
      auctionState: determineTodaysAuctionState(
        [condition, lane, combinedText].filter(Boolean).join(' | '),
      ),
    };
  }

  if (pageKey === 'sale-list') {
    const lotSource = values['Lot #'] ?? values['Lot'] ?? values['Item #'] ?? row.primaryUrl ?? '';
    const location = values['Location'] ?? values['Lot Info'] ?? values['Lot'] ?? null;
    const saleInfo = values['Sale Info'] ?? values['Sale Date'] ?? null;

    return {
      lotNumber: parseLotNumber(lotSource),
      year: parseInteger(values['Year']),
      make: values['Make'] ?? null,
      model: values['Model'] ?? null,
      location,
      auctionDate: parseDate(saleInfo ?? undefined),
      odometer: values['Odometer'] ?? null,
      titleCode: values['Title'] ?? values['Title Type'] ?? null,
      damage:
        values['Damage'] ??
        values['Primary Damage'] ??
        values['Condition'] ??
        values['Conditions'] ??
        null,
      estimatedValue: parseCurrency(values['Est. Retail Value'] ?? values['Retail Value']),
      currentBid: parseCurrency(values['Current Bid']),
      sourceUrl: row.primaryUrl,
      imageUrl: row.imageUrl ?? null,
      description: buildVehicleDescription({
        location,
        titleCode: values['Title'] ?? values['Title Type'],
        damage:
          values['Damage'] ??
          values['Primary Damage'] ??
          values['Condition'] ??
          values['Conditions'],
        bidStatus: saleInfo ?? undefined,
      }),
    };
  }

  return {};
}
