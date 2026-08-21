import { AiInsightsService } from './ai-insights.service';

describe('AiInsightsService', () => {
  const service = new AiInsightsService({ aiNvidiaApiKey: undefined } as any);

  it('flags missing and high-risk auction data while lowering the suggested ceiling', async () => {
    const review = await service.reviewLot({
      lotNumber: '12345678',
      estimatedValue: 20_000,
      titleCode: 'Salvage certificate',
      damage: 'Flood damage',
      imageUrls: [],
    });

    expect(review.mode).toBe('deterministic-advisory');
    expect(review.suggestedBidCeiling).toBe(11_000);
    expect(review.confidence).toBeLessThan(60);
    expect(review.signals.map((signal) => signal.title)).toEqual(
      expect.arrayContaining([
        'VIN is missing',
        'Title needs specialist review',
        'High-risk damage indicator',
        'No lot photos saved',
      ]),
    );
  });

  it('returns a higher-confidence review for a complete low-risk record', async () => {
    const review = await service.reviewLot({
      lotNumber: '12345678',
      year: 2022,
      make: 'Toyota',
      model: 'Corolla',
      vin: '1ABCDEFGH12345678',
      titleCode: 'Clean title',
      damage: 'Minor front damage',
      odometer: '31,000 mi',
      estimatedValue: 20_000,
      imageUrls: ['https://images.example.com/lot.jpg'],
      purchase: { totalCost: 12_000 },
    });

    expect(review.suggestedBidCeiling).toBe(13_600);
    expect(review.acquisitionDelta).toBe(8_000);
    expect(review.confidence).toBeGreaterThan(70);
    expect(review.sourceFields).toEqual(expect.arrayContaining(['estimatedValue', 'damage']));
  });

  it('classifies malformed or incomplete scraper output and recommends a refresh', () => {
    const audit = service.auditScrape({
      lotNumber: 'unknown',
      year: 1700,
      vin: 'not-a-vin',
      description: '<html>Access denied - captcha required</html>',
      estimatedValue: 0,
      imageUrls: ['https://images.example.com/lot.jpg', 'https://images.example.com/lot.jpg'],
    });

    expect(audit.status).toBe('unreliable');
    expect(audit.recommendedAction).toBe('refresh-lot');
    expect(audit.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'invalid_lot_number',
        'implausible_year',
        'upstream_error_text',
        'incomplete_snapshot',
      ]),
    );
  });

  it('marks a lot as not ready when essential bid-verification evidence is missing', () => {
    const checklist = service.createPreBidChecklist({
      lotNumber: '12345678',
      titleCode: 'Salvage certificate',
      damage: 'Flood damage',
      imageUrls: [],
    });

    expect(checklist.status).toBe('not-ready');
    expect(
      checklist.checks.filter((check) => check.status === 'required').map((check) => check.title),
    ).toEqual(
      expect.arrayContaining(['Confirm VIN', 'Inspect lot photos', 'Set a value reference']),
    );
    expect(
      checklist.checks.filter((check) => check.status === 'review').map((check) => check.title),
    ).toEqual(expect.arrayContaining(['Review title restrictions', 'Review major damage']));
  });
});
