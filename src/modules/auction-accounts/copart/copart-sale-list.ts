import { AiInsightsService } from '../../ai-insights/ai-insights.service';
import { CopartPageRow } from '../auction-accounts.service';
import { buildCopartLotUrl, formatCopartSaleDate, parseLotNumber } from './copart-parsing';

export function buildCopartSaleListResult(rows: CopartPageRow[], snapshotLabel: string | null) {
  const extractSaleListLotNumber = (row: CopartPageRow, index: number) => {
    const lotCandidates = [
      row.normalized?.lotNumber,
      row.values['Lot #'],
      row.values['Lot Number'],
      row.values['Lot'],
      row.values['Item #'],
      row.values['Item Number'],
      row.primaryUrl?.match(/\/lot\/(\d{4,})/)?.[1] ?? null,
      row.primaryUrl ?? null,
      ...Object.values(row.values),
    ];

    for (const candidate of lotCandidates) {
      const lotNumber = parseLotNumber(typeof candidate === 'string' ? candidate : undefined);
      if (lotNumber) {
        return lotNumber;
      }
    }

    const fallbackLabel =
      row.values['Lot #'] ||
      row.values['Lot'] ||
      row.values['Item #'] ||
      row.values['Item Number'] ||
      row.primaryUrl ||
      null;

    return fallbackLabel ? fallbackLabel.replace(/\s+/g, ' ').trim() : `row-${index + 1}`;
  };

  const parsedRows = rows
    .map((row, index) => {
      const normalized = row.normalized ?? {};
      const lotNumber = extractSaleListLotNumber(row, index);
      const normalizedLocation =
        typeof normalized.location === 'string' ? normalized.location : null;
      const normalizedTitleCode =
        typeof normalized.titleCode === 'string' ? normalized.titleCode : null;
      const normalizedOdometer =
        typeof normalized.odometer === 'string' ? normalized.odometer : null;
      const normalizedVin = typeof normalized.vin === 'string' ? normalized.vin : null;
      const normalizedYear = typeof normalized.year === 'number' ? normalized.year : null;
      const normalizedMake = typeof normalized.make === 'string' ? normalized.make : null;
      const normalizedModel = typeof normalized.model === 'string' ? normalized.model : null;
      const normalizedEstimatedValue =
        typeof normalized.estimatedValue === 'number' ? normalized.estimatedValue : null;
      const normalizedCurrentBid =
        typeof normalized.currentBid === 'number' ? normalized.currentBid : null;
      const normalizedAuctionDateDisplay =
        typeof normalized.auctionDate === 'string'
          ? formatCopartSaleDate(normalized.auctionDate)
          : null;
      const damage =
        (typeof normalized.damage === 'string' ? normalized.damage : null) ||
        row.values['Damage'] ||
        row.values['Primary Damage'] ||
        null;
      const estRetailMatch = (
        row.values['Est. Retail Value'] ||
        row.values['Retail Value'] ||
        ''
      ).match(/\$[\d,]+(?:\.\d{2})?/);
      const estRetail =
        normalizedEstimatedValue ??
        (estRetailMatch ? parseInt(estRetailMatch[0].replace(/[^0-9]/g, ''), 10) : null);
      const currentBidMatch = (row.values['Current Bid'] || '').match(/\$[\d,]+(?:\.\d{2})?/);
      const currentBid =
        normalizedCurrentBid ??
        (currentBidMatch ? parseInt(currentBidMatch[0].replace(/[^0-9]/g, ''), 10) : null);

      const lotInfo = row.values['Lot Info'] || row.values['Lot'] || null;
      const vehicleInfo =
        row.values['Vehicle Info'] ||
        row.values['Vehicle'] ||
        (normalizedMake || row.values['Make']
          ? `${normalizedYear || row.values['Year'] || ''} ${normalizedMake || row.values['Make'] || ''} ${normalizedModel || row.values['Model'] || ''}`.trim()
          : null);
      const condition = row.values['Condition'] || row.values['Conditions'] || null;
      const saleInfo = row.values['Sale Info'] || row.values['Sale Date'] || null;
      const engineType =
        row.values['Engine'] || row.values['Engine Type'] || row.values['Engine type'] || null;
      const cylinders = row.values['Cylinders'] || row.values['Cyl'] || null;
      const vin = row.values['VIN'] || row.values['Vin'] || null;
      const odometerDescription =
        row.values['Odometer Description'] ||
        row.values['Odometer Desc'] ||
        row.values['Odom Branded'] ||
        null;
      const saleName = row.values['Sale Name'] || row.values['Sale name'] || null;
      const autoGrade = row.values['Auto Grade'] || row.values['Grade'] || null;
      const saleLight = row.values['Sale Light'] || row.values['SaleLight'] || null;
      const announcements = row.values['Announcements'] || row.values['Announcement'] || null;
      const itemNumber = row.values['Item #'] || row.values['Item Number'] || null;
      const myBidMatch = (row.values['My Bid'] || '').match(/\$[\d,]+(?:\.\d{2})?/);
      const myBid = myBidMatch ? parseInt(myBidMatch[0].replace(/[^0-9]/g, ''), 10) : null;

      return {
        lotNumber,
        lotInfo,
        vehicleInfo,
        condition,
        saleInfo: saleInfo || normalizedAuctionDateDisplay,
        location: normalizedLocation || row.values['Location'] || lotInfo,
        year: normalizedYear ?? (parseInt(row.values['Year'] || '', 10) || null),
        make: normalizedMake || row.values['Make'] || null,
        model: normalizedModel || row.values['Model'] || null,
        damage,
        titleCode: normalizedTitleCode || row.values['Title'] || row.values['Title Type'] || null,
        odometer: normalizedOdometer || row.values['Odometer'] || null,
        estimatedRetailValue: estRetail,
        currentBid,
        primaryUrl: /^\d{6,}$/.test(lotNumber) ? buildCopartLotUrl(lotNumber) : null,
        sourceUrl: /^\d{6,}$/.test(lotNumber) ? buildCopartLotUrl(lotNumber) : null,
        imageUrl:
          row.imageUrl ??
          (typeof row.normalized?.imageUrl === 'string' ? row.normalized.imageUrl : null),
        engineType,
        cylinders,
        vin: normalizedVin || vin,
        odometerDescription,
        saleName,
        autoGrade,
        saleLight,
        announcements,
        itemNumber,
        myBid,
      };
    })
    .filter((entry) => /^\d{6,}$/.test(entry.lotNumber));

  const lotsByNumber = new Map<string, (typeof parsedRows)[number]>();
  for (const row of parsedRows) {
    const existing = lotsByNumber.get(row.lotNumber);
    const existingFieldCount = existing
      ? Object.values(existing).filter((value) => value !== null && value !== '').length
      : 0;
    const rowFieldCount = Object.values(row).filter(
      (value) => value !== null && value !== '',
    ).length;

    if (!existing || rowFieldCount > existingFieldCount) {
      lotsByNumber.set(row.lotNumber, row);
    }
  }
  const uniqueParsedRows = Array.from(lotsByNumber.values());

  const detailsTitle = snapshotLabel || 'Copart Sale List';

  return {
    details: {
      title: detailsTitle,
      lane: null,
      start_time: null,
    },
    lots: uniqueParsedRows.map((row) => ({
      lotNumber: row.lotNumber,
      year: row.year,
      make: row.make,
      model: row.model,
      location: row.location,
      auctionDate: row.saleInfo,
      odometer: row.odometer,
      titleCode: row.titleCode,
      damage: row.damage,
      estimatedValue: row.estimatedRetailValue,
      currentBid: row.currentBid,
      sourceUrl: row.sourceUrl,
      imageUrl: row.imageUrl,
      auctionState: row.condition,
      engineType: row.engineType,
      cylinders: row.cylinders,
      vin: row.vin,
      odometerDescription: row.odometerDescription,
      saleName: row.saleName,
      autoGrade: row.autoGrade,
      saleLight: row.saleLight,
      announcements: row.announcements,
      itemNumber: row.itemNumber,
      myBid: row.myBid,
      aiReview: AiInsightsService.createDeterministicReview({
        lotNumber: row.lotNumber,
        year: row.year,
        make: row.make,
        model: row.model,
        vin: row.vin,
        location: row.location,
        titleCode: row.titleCode,
        damage: row.damage,
        odometer: row.odometer,
        estimatedValue: row.estimatedRetailValue,
        description: row.announcements ?? row.condition,
        imageUrls: row.imageUrl ? [row.imageUrl] : [],
      }),
    })),
    rowCount: uniqueParsedRows.length,
    rows: uniqueParsedRows,
  };
}
