import {
  computeBuyerFee,
  computeLocalValuation,
  computeVirtualBidFee,
} from './landed-cost-calculator';

describe('computeBuyerFee', () => {
  it('applies the secured bracket for the bid amount', () => {
    expect(computeBuyerFee(50, 'secured')).toBe(1);
    expect(computeBuyerFee(150, 'secured')).toBe(25);
    expect(computeBuyerFee(650, 'secured')).toBe(150);
    expect(computeBuyerFee(1250, 'secured')).toBe(250);
    expect(computeBuyerFee(4999, 'secured')).toBe(625);
    expect(computeBuyerFee(5000, 'secured')).toBe(650);
    expect(computeBuyerFee(12000, 'secured')).toBe(725);
  });

  it('charges a percentage above the last bracket', () => {
    expect(computeBuyerFee(20000, 'secured')).toBe(1200);
  });

  it('adds the unsecured surcharge on top of the secured fee', () => {
    expect(computeBuyerFee(5000, 'unsecured')).toBe(750);
    expect(computeBuyerFee(50, 'unsecured')).toBe(26);
  });

  it('clamps negative and non-finite amounts to zero', () => {
    expect(computeBuyerFee(-100, 'secured')).toBe(1);
    expect(computeBuyerFee(Number.NaN, 'secured')).toBe(1);
  });
});

describe('computeVirtualBidFee', () => {
  it('steps through the virtual bid brackets', () => {
    expect(computeVirtualBidFee(50)).toBe(0);
    expect(computeVirtualBidFee(200)).toBe(39);
    expect(computeVirtualBidFee(700)).toBe(49);
    expect(computeVirtualBidFee(1200)).toBe(69);
    expect(computeVirtualBidFee(1800)).toBe(79);
    expect(computeVirtualBidFee(3000)).toBe(89);
    expect(computeVirtualBidFee(5000)).toBe(99);
    expect(computeVirtualBidFee(7000)).toBe(119);
    expect(computeVirtualBidFee(9000)).toBe(129);
  });

  it('treats invalid input as zero', () => {
    expect(computeVirtualBidFee(-5)).toBe(0);
    expect(computeVirtualBidFee(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('computeLocalValuation', () => {
  const base = {
    year: 2019,
    odometer: '96000',
    damage: 'Front End',
    titleCode: 'Clean',
    shipping: 650,
    broker: 250,
    exp: 0,
    paymentMethod: 'secured' as const,
  };

  it('uses a provided retail estimate when it is plausible', () => {
    expect(computeLocalValuation({ ...base, estimatedRetailValue: 22000 }).cleanRetail).toBe(22000);
  });

  it('ignores an implausibly low retail estimate', () => {
    const valuation = computeLocalValuation({ ...base, estimatedRetailValue: 100 });
    expect(valuation.cleanRetail).toBeGreaterThan(4500);
  });

  it('discounts a salvage title more than a clean one and a non-repairable more than salvage', () => {
    const clean = computeLocalValuation({ ...base, titleCode: 'Clean' });
    const salvage = computeLocalValuation({ ...base, titleCode: 'Salvage' });
    const destruction = computeLocalValuation({ ...base, titleCode: 'Non-Repairable Destruction' });

    expect(clean.salvageAcv).toBeGreaterThan(salvage.salvageAcv);
    expect(salvage.salvageAcv).toBeGreaterThan(destruction.salvageAcv);
  });

  it('discounts fire or flood damage deeper than cosmetic damage', () => {
    const minor = computeLocalValuation({ ...base, damage: 'Minor Dent' });
    const fire = computeLocalValuation({ ...base, damage: 'Burn' });
    expect(minor.salvageAcv).toBeGreaterThan(fire.salvageAcv);
  });

  it('keeps the recommended bid within the valuation budget once landed fees are added', () => {
    const valuation = computeLocalValuation(base);
    const bid = valuation.recommendedMaxBid;
    const landed =
      bid +
      computeBuyerFee(bid, base.paymentMethod) +
      computeVirtualBidFee(bid) +
      (bid > 0 ? 109 : 0) +
      base.shipping +
      base.broker +
      base.exp;

    expect(bid).toBeGreaterThan(0);
    expect(bid % 50).toBe(0);
    expect(landed).toBeLessThanOrEqual(valuation.salvageAcv * 0.82);
  });

  it('rewards a lower odometer with a higher valuation', () => {
    const low = computeLocalValuation({ ...base, odometer: '20000' });
    const high = computeLocalValuation({ ...base, odometer: '180000' });
    expect(low.salvageAcv).toBeGreaterThan(high.salvageAcv);
  });
});
