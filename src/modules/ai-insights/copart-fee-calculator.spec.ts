import {
  calculateCopartBuyerFee,
  calculateCopartLandedCost,
  calculateCopartVirtualBidFee,
} from './copart-fee-calculator';

describe('copart-fee-calculator', () => {
  it('computes tiered secured buyer fees and 6% above $15,000', () => {
    expect(calculateCopartBuyerFee(5000, 'secured')).toBe(650);
    expect(calculateCopartBuyerFee(20000, 'secured')).toBe(1200);
    expect(calculateCopartBuyerFee(20000, 'unsecured')).toBe(1600);
  });

  it('computes virtual bid fee tiers', () => {
    expect(calculateCopartVirtualBidFee(50)).toBe(0);
    expect(calculateCopartVirtualBidFee(1200)).toBe(69);
    expect(calculateCopartVirtualBidFee(9000)).toBe(129);
  });

  it('calculates total landed cost including shipping, broker, and export fees', () => {
    const result = calculateCopartLandedCost({
      bidAmount: 5000,
      paymentMethod: 'secured',
      shippingEstimate: 650,
      brokerFee: 250,
      exportFee: 150,
    });

    expect(result.buyerFee).toBe(650);
    expect(result.virtualBidFee).toBe(99);
    expect(result.gateFee).toBe(79);
    expect(result.environmentalFee).toBe(10);
    expect(result.titlePickupFee).toBe(20);
    expect(result.copartFeesSubtotal).toBe(858);
    expect(result.totalLandedCost).toBe(6908);
    expect(result.effectiveFeePercent).toBe(38.16);
  });
});

