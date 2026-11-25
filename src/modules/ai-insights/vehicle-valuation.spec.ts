import { estimateVehicleValuation } from './vehicle-valuation';

describe('estimateVehicleValuation', () => {
  it('computes clean retail, salvage ACV, and recommended max bid with high confidence', () => {
    const result = estimateVehicleValuation({
      year: 2022,
      make: 'Toyota',
      model: 'Camry',
      odometer: '32,000 ACTUAL',
      damage: 'FRONT END',
      titleCode: 'SALVAGE CERTIFICATE',
      estimatedRetailValue: 26000,
    });

    expect(result.estimatedCleanRetail).toBe(26000);
    expect(result.odometerMiles).toBe(32000);
    expect(result.titleCategory).toBe('salvage');
    expect(result.damageSeverity).toBe('moderate');
    expect(result.estimatedSalvageAcv).toBeGreaterThan(5000);
    expect(result.recommendedMaxBid).toBeGreaterThan(0);
    expect(result.projectedLandedAtMaxBid).toBeLessThanOrEqual(result.estimatedSalvageAcv);
    expect(result.confidence).toBe('high');
  });

  it('heavily discounts flood/burn non-repairable vehicles and emits risk flags', () => {
    const result = estimateVehicleValuation({
      year: 2021,
      odometer: '185,000',
      damage: 'WATER/FLOOD',
      titleCode: 'CERTIFICATE OF DESTRUCTION',
      estimatedRetailValue: 22000,
    });

    expect(result.titleCategory).toBe('non-repairable');
    expect(result.damageSeverity).toBe('severe');
    expect(result.estimatedSalvageAcv).toBeLessThan(6000);
    expect(result.riskFlags.length).toBeGreaterThanOrEqual(3);
  });
});
