import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { get } from '@/lib/api';
import {
  computeBuyerFee,
  computeLocalValuation,
  computeVirtualBidFee,
  LandedCostCalculator,
} from './landed-cost-calculator';

jest.mock('@/lib/api', () => ({ get: jest.fn() }));

const baseValuation = {
  year: 2020,
  odometer: null,
  damage: null,
  titleCode: 'clean',
  estimatedRetailValue: 20000,
  shipping: 0,
  broker: 0,
  exp: 0,
  paymentMethod: 'secured' as const,
};

const landedCostAt = (bid: number) =>
  bid + computeBuyerFee(bid, 'secured') + computeVirtualBidFee(bid) + 109;

describe('computeBuyerFee', () => {
  it.each([
    [0, 1],
    [99, 1],
    [100, 25],
    [499, 110],
    [500, 135],
    [999, 195],
    [1000, 230],
    [4999, 625],
    [5000, 650],
    [14999, 725],
    [15000, 900],
    [20000, 1200],
  ])('charges %i dollars on a %s secured bid as %i', (bid, expected) => {
    expect(computeBuyerFee(bid, 'secured')).toBe(expected);
  });

  it('adds the unsecured surcharge on top of the secured fee', () => {
    expect(computeBuyerFee(1000, 'unsecured')).toBe(255);
    expect(computeBuyerFee(5000, 'unsecured')).toBe(750);
    expect(computeBuyerFee(0, 'unsecured')).toBe(26);
  });

  it('treats negative and non-finite bids as zero', () => {
    expect(computeBuyerFee(-500, 'secured')).toBe(1);
    expect(computeBuyerFee(Number.NaN, 'secured')).toBe(1);
    expect(computeBuyerFee(Number.POSITIVE_INFINITY, 'secured')).toBe(1);
  });
});

describe('computeVirtualBidFee', () => {
  it.each([
    [0, 0],
    [99, 0],
    [100, 39],
    [499, 39],
    [500, 49],
    [1000, 69],
    [1999, 79],
    [2000, 89],
    [3999, 89],
    [4000, 99],
    [5999, 99],
    [6000, 119],
    [7999, 119],
    [8000, 129],
    [50000, 129],
  ])('charges %i dollars on a %i bid', (bid, expected) => {
    expect(computeVirtualBidFee(bid)).toBe(expected);
  });

  it('treats negative bids as zero', () => {
    expect(computeVirtualBidFee(-100)).toBe(0);
  });
});

describe('computeLocalValuation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-06-15T12:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps the recommended bid inside the target budget', () => {
    const valuation = computeLocalValuation(baseValuation);
    const targetBudget = valuation.salvageAcv * 0.82;

    expect(valuation.recommendedMaxBid).toBeGreaterThan(0);
    expect(valuation.recommendedMaxBid % 50).toBe(0);
    expect(landedCostAt(valuation.recommendedMaxBid)).toBeLessThanOrEqual(targetBudget);
    expect(landedCostAt(valuation.recommendedMaxBid + 50)).toBeGreaterThan(targetBudget);
  });

  it('discounts branded titles more than clean ones', () => {
    const clean = computeLocalValuation(baseValuation);
    const rebuilt = computeLocalValuation({ ...baseValuation, titleCode: 'rebuilt' });
    const salvage = computeLocalValuation({ ...baseValuation, titleCode: 'salvage' });
    const destruction = computeLocalValuation({
      ...baseValuation,
      titleCode: 'certificate of destruction',
    });

    expect(clean.salvageAcv).toBeGreaterThan(rebuilt.salvageAcv);
    expect(rebuilt.salvageAcv).toBeGreaterThan(salvage.salvageAcv);
    expect(salvage.salvageAcv).toBeGreaterThan(destruction.salvageAcv);
  });

  it('discounts severe damage and high mileage', () => {
    const base = computeLocalValuation(baseValuation);
    const burned = computeLocalValuation({ ...baseValuation, damage: 'burn' });
    const rolled = computeLocalValuation({ ...baseValuation, damage: 'rollover' });
    const highMiles = computeLocalValuation({ ...baseValuation, odometer: '250,000 mi' });

    expect(base.salvageAcv).toBeGreaterThan(rolled.salvageAcv);
    expect(rolled.salvageAcv).toBeGreaterThan(burned.salvageAcv);
    expect(base.salvageAcv).toBeGreaterThan(highMiles.salvageAcv);
    expect(highMiles.cleanRetail).toBe(base.cleanRetail);
  });

  it('falls back to an age-based retail estimate when no valuation is supplied', () => {
    const withoutRetail = computeLocalValuation({ ...baseValuation, estimatedRetailValue: null });
    const withRetail = computeLocalValuation({ ...baseValuation, estimatedRetailValue: 30000 });

    expect(withoutRetail.cleanRetail).toBeGreaterThanOrEqual(4500);
    expect(withRetail.cleanRetail).toBe(30000);
    expect(withRetail.salvageAcv).toBeGreaterThan(withoutRetail.salvageAcv);
  });

  it('ignores implausible model years and odometer readings', () => {
    const futureYear = computeLocalValuation({ ...baseValuation, year: 2099 });
    const defaultYear = computeLocalValuation({ ...baseValuation, year: null });
    const impossibleMiles = computeLocalValuation({
      ...baseValuation,
      odometer: '9,999,999',
    });
    const noOdometer = computeLocalValuation(baseValuation);

    expect(futureYear).toEqual(defaultYear);
    expect(impossibleMiles.salvageAcv).toBe(noOdometer.salvageAcv);
  });
});

const decodedVin = {
  vin: '1HGCM82633A004352',
  year: 2021,
  make: 'Honda',
  model: 'Accord',
  trim: 'EX',
  bodyClass: 'Sedan',
  driveType: 'FWD',
  fuelType: 'Gasoline',
  engineCylinders: '4',
  engineDisplacementL: '2.4',
  engineHp: '185',
  transmissionStyle: 'Automatic',
  plantCountry: 'United States',
  recalls: {
    recallCount: 1,
    hasDoNotDrive: false,
    hasParkOutside: true,
    recalls: [
      {
        campaignNumber: '24V-001',
        component: 'Fuel pump',
        summary: 'Fuel pump may fail',
        remedy: 'Replace fuel pump',
        parkIt: false,
        parkOutSide: true,
      },
    ],
  },
};

describe('LandedCostCalculator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('summarizes the landed cost for the default bid', () => {
    render(<LandedCostCalculator />);

    expect(screen.getByText('Copart Buyer Fee (secured)')).toBeInTheDocument();
    expect(screen.getByText('$650.00')).toBeInTheDocument();
    expect(screen.getByText('$99.00')).toBeInTheDocument();
    expect(screen.getByText('$109.00')).toBeInTheDocument();
    expect(screen.getByText('$6,758.00')).toBeInTheDocument();
  });

  it('recalculates when the bid and fee inputs change', () => {
    render(<LandedCostCalculator />);

    fireEvent.change(screen.getByLabelText('Target Bid (USD)'), { target: { value: '100' } });
    expect(screen.getByText('$1,173.00')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Shipping Estimate (USD)'), {
      target: { value: '0' },
    });
    fireEvent.change(screen.getByLabelText('Broker Fee (USD)'), { target: { value: '0' } });
    expect(screen.getByText('$273.00')).toBeInTheDocument();
  });

  it('switches to the unsecured buyer fee', () => {
    render(<LandedCostCalculator />);

    fireEvent.click(screen.getByRole('button', { name: 'unsecured' }));

    expect(screen.getByText('Copart Buyer Fee (unsecured)')).toBeInTheDocument();
    expect(screen.getByText('$750.00')).toBeInTheDocument();
    expect(screen.getByText('$6,858.00')).toBeInTheDocument();
  });

  it('applies the guardrail bid', () => {
    render(<LandedCostCalculator />);

    const guardrailValue = screen.getByText('Max Bid Guardrail').nextElementSibling?.textContent;
    const expectedBid = Number(guardrailValue?.replace(/[$,]/g, ''));
    expect(expectedBid).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Apply bid' }));

    expect(screen.getByLabelText('Target Bid (USD)')).toHaveValue(expectedBid);
  });

  it('validates the VIN length before decoding', async () => {
    render(<LandedCostCalculator />);

    fireEvent.change(screen.getByPlaceholderText('Enter 17-character VIN'), {
      target: { value: 'SHORTVIN' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decode' }));

    expect(await screen.findByText('Enter a valid 17-character VIN.')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('decodes a VIN and lists its safety recalls', async () => {
    (get as jest.Mock).mockResolvedValue(decodedVin);
    render(<LandedCostCalculator />);

    fireEvent.change(screen.getByPlaceholderText('Enter 17-character VIN'), {
      target: { value: ' 1hgcm82633a004352 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decode' }));

    expect(await screen.findByText('2021 Honda Accord EX')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/ai/vin/1HGCM82633A004352');
    expect(screen.getByText('NHTSA Safety Recalls (1)')).toBeInTheDocument();
    expect(screen.getByText('Park Outside')).toBeInTheDocument();
    expect(screen.getByText('24V-001 · Fuel pump')).toBeInTheDocument();
  });

  it('reports a VIN decode failure', async () => {
    (get as jest.Mock).mockRejectedValue(new Error('VIN lookup failed'));
    render(<LandedCostCalculator />);

    fireEvent.change(screen.getByPlaceholderText('Enter 17-character VIN'), {
      target: { value: '1HGCM82633A004352' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decode' }));

    expect(await screen.findByText('VIN lookup failed')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Decode' })).toBeEnabled());
  });

  it('hides the VIN decoder when disabled', () => {
    render(<LandedCostCalculator enableVinDecode={false} />);

    expect(screen.queryByText('NHTSA VIN Decoder & Open Safety Recalls')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Enter 17-character VIN')).not.toBeInTheDocument();
  });
});
