import { AiInsightsController } from './ai-insights.controller';
import { calculateCopartLandedCost } from './copart-fee-calculator';
import { estimateVehicleValuation } from './vehicle-valuation';

jest.mock('./vehicle-valuation', () => ({
  estimateVehicleValuation: jest.fn().mockReturnValue({ estimate: 1 }),
}));
jest.mock('./copart-fee-calculator', () => ({
  calculateCopartLandedCost: jest.fn().mockReturnValue({ total: 1 }),
}));

const mockEstimate = estimateVehicleValuation as jest.MockedFunction<
  typeof estimateVehicleValuation
>;
const mockLandedCost = calculateCopartLandedCost as jest.MockedFunction<
  typeof calculateCopartLandedCost
>;

const ACTOR = { id: 'user-1', email: 'u@example.com', role: 'broker' } as never;

function createController(overrides: Record<string, unknown> = {}) {
  const aiInsightsService = {
    reviewLot: jest.fn().mockResolvedValue({ review: true }),
    auditScrape: jest.fn().mockReturnValue({ audit: true }),
    createPreBidChecklist: jest.fn().mockResolvedValue({ checklist: true }),
    reviewSearchResult: jest.fn().mockReturnValue({ aiReview: true }),
    ...((overrides.aiInsightsService as object) || {}),
  };
  const vehiclesService = {
    findOneDetailed: jest.fn().mockResolvedValue({
      id: 'vehicle-1',
      year: 2020,
      make: 'Toyota',
      model: 'Camry',
      odometer: 50000,
      damage: 'Front',
      titleCode: 'CLEAN',
      estimatedValue: '12000',
    }),
    searchAuthenticatedCopartInventory: jest.fn().mockResolvedValue({
      results: [
        {
          lotNumber: '12345678',
          location: 'CA - Los Angeles',
          titleType: 'CLEAN',
          damage: 'Front',
          odometer: 1000,
          estimatedRetailValue: 9000,
          saleInfo: 'Run and Drive',
          imageUrl: 'https://img.example/1.jpg',
        },
      ],
    }),
    getAuthenticatedCopartLotDetail: jest.fn().mockResolvedValue({
      lotNumber: '12345678',
      titleCode: 'SALVAGE',
      estimatedValue: 5000,
      damage: 'Rear',
    }),
    ...((overrides.vehiclesService as object) || {}),
  };
  const vinDecoderService = {
    decodeVin: jest.fn().mockResolvedValue({ vin: '1HGCM82633A004352' }),
    getSafetyRecallsByVin: jest.fn().mockResolvedValue({
      decoded: { vin: '1HGCM82633A004352' },
      recalls: [{ campaign: '1' }],
    }),
    getSafetyRecalls: jest.fn().mockResolvedValue([{ campaign: '2' }]),
    ...((overrides.vinDecoderService as object) || {}),
  };

  const controller = new AiInsightsController(
    aiInsightsService as never,
    vehiclesService as never,
    vinDecoderService as never,
  );

  return { controller, aiInsightsService, vehiclesService, vinDecoderService };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('AiInsightsController', () => {
  describe('decodeVin', () => {
    it('skips recall lookup when includeRecalls is false', async () => {
      const { controller, vinDecoderService } = createController();

      await expect(controller.decodeVin('1HGCM82633A004352', 'false')).resolves.toEqual({
        vin: '1HGCM82633A004352',
      });

      expect(vinDecoderService.decodeVin).toHaveBeenCalledWith('1HGCM82633A004352');
      expect(vinDecoderService.getSafetyRecallsByVin).not.toHaveBeenCalled();
    });

    it('merges decoded data with recalls by default', async () => {
      const { controller } = createController();

      await expect(controller.decodeVin('1HGCM82633A004352', undefined)).resolves.toEqual({
        vin: '1HGCM82633A004352',
        recalls: [{ campaign: '1' }],
      });
    });
  });

  describe('getRecalls', () => {
    it('looks up by vin when one is provided', async () => {
      const { controller, vinDecoderService } = createController();

      await controller.getRecalls('  1HGCM82633A004352 ', 'Toyota', 'Camry', '2020');

      expect(vinDecoderService.getSafetyRecallsByVin).toHaveBeenCalledWith('1HGCM82633A004352');
      expect(vinDecoderService.getSafetyRecalls).not.toHaveBeenCalled();
    });

    it('falls back to make, model and year when the vin is blank', async () => {
      const { controller, vinDecoderService } = createController();

      await controller.getRecalls('   ', 'Toyota', undefined, '2020');

      expect(vinDecoderService.getSafetyRecalls).toHaveBeenCalledWith({
        make: 'Toyota',
        model: '',
        year: 2020,
      });
    });
  });

  describe('valuation', () => {
    it('parses numeric query strings for the valuation estimate', () => {
      const { controller } = createController();

      controller.getValuationEstimate(
        '2020',
        'Toyota',
        'Camry',
        '120000',
        'Front',
        'CLEAN',
        '15000',
        '800',
        '300',
        '200',
      );

      expect(mockEstimate).toHaveBeenCalledWith({
        year: 2020,
        make: 'Toyota',
        model: 'Camry',
        odometer: '120000',
        damage: 'Front',
        titleCode: 'CLEAN',
        estimatedRetailValue: 15000,
        shippingEstimate: 800,
        brokerFee: 300,
        exportFee: 200,
      });
    });

    it('passes undefined for missing valuation query values', () => {
      const { controller } = createController();

      controller.getValuationEstimate();

      expect(mockEstimate).toHaveBeenCalledWith({
        year: undefined,
        make: undefined,
        model: undefined,
        odometer: undefined,
        damage: undefined,
        titleCode: undefined,
        estimatedRetailValue: undefined,
        shippingEstimate: undefined,
        brokerFee: undefined,
        exportFee: undefined,
      });
    });

    it('values a stored vehicle using the actor-scoped lookup', async () => {
      const { controller, vehiclesService } = createController();

      await controller.getVehicleValuation({ user: ACTOR }, 'b3e8f0f0-0000-4000-8000-000000000000');

      expect(vehiclesService.findOneDetailed).toHaveBeenCalledWith(
        'b3e8f0f0-0000-4000-8000-000000000000',
        ACTOR,
      );
      expect(mockEstimate).toHaveBeenCalledWith({
        year: 2020,
        make: 'Toyota',
        model: 'Camry',
        odometer: 50000,
        damage: 'Front',
        titleCode: 'CLEAN',
        estimatedRetailValue: 12000,
      });
    });

    it('passes null when the vehicle has no estimated value', async () => {
      const { controller } = createController({
        vehiclesService: { findOneDetailed: jest.fn().mockResolvedValue({ estimatedValue: null }) },
      });

      await controller.getVehicleValuation({ user: ACTOR }, 'b3e8f0f0-0000-4000-8000-000000000000');

      expect(mockEstimate).toHaveBeenCalledWith(
        expect.objectContaining({ estimatedRetailValue: null }),
      );
    });
  });

  describe('getLandedCost', () => {
    it('parses the bid amount and fee query strings', () => {
      const { controller } = createController();

      controller.getLandedCost('5000', 'wire' as never, '700', '250', '150');

      expect(mockLandedCost).toHaveBeenCalledWith({
        bidAmount: 5000,
        paymentMethod: 'wire',
        shippingEstimate: 700,
        brokerFee: 250,
        exportFee: 150,
      });
    });

    it('defaults unparseable values to zero', () => {
      const { controller } = createController();

      controller.getLandedCost('abc', undefined, undefined, undefined, undefined);

      expect(mockLandedCost).toHaveBeenCalledWith({
        bidAmount: 0,
        paymentMethod: undefined,
        shippingEstimate: 0,
        brokerFee: 0,
        exportFee: 0,
      });
    });
  });

  describe('vehicle-scoped AI insights', () => {
    it('forwards the detailed vehicle to the lot review', async () => {
      const { controller, aiInsightsService } = createController();

      await expect(
        controller.reviewLot({ user: ACTOR }, 'b3e8f0f0-0000-4000-8000-000000000000'),
      ).resolves.toEqual({ review: true });

      expect(aiInsightsService.reviewLot).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'vehicle-1' }),
      );
    });

    it('returns scrape audits and pre-bid checklists', async () => {
      const { controller, aiInsightsService } = createController();

      await expect(
        controller.auditScrape({ user: ACTOR }, 'b3e8f0f0-0000-4000-8000-000000000000'),
      ).resolves.toEqual({ audit: true });
      await expect(
        controller.getPreBidChecklist({ user: ACTOR }, 'b3e8f0f0-0000-4000-8000-000000000000'),
      ).resolves.toEqual({ checklist: true });

      expect(aiInsightsService.auditScrape).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'vehicle-1' }),
      );
      expect(aiInsightsService.createPreBidChecklist).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'vehicle-1' }),
      );
    });
  });

  describe('authenticated Copart search', () => {
    it('trims the query, parses the limit and attaches AI reviews', async () => {
      const { controller, vehiclesService, aiInsightsService } = createController();

      const result = await controller.searchAuthenticatedCopartInventory(
        { user: ACTOR },
        '  camry  ',
        '25',
        'account-1',
      );

      expect(vehiclesService.searchAuthenticatedCopartInventory).toHaveBeenCalledWith(
        ACTOR,
        'camry',
        25,
        'account-1',
      );
      expect(result.source).toBe('authenticated-copart-session');
      expect(result.results[0]).toEqual(
        expect.objectContaining({ lotNumber: '12345678', aiReview: { aiReview: true } }),
      );
      expect(aiInsightsService.reviewSearchResult).toHaveBeenCalledWith(
        expect.objectContaining({
          lotNumber: '12345678',
          titleCode: 'CLEAN',
          estimatedValue: 9000,
          imageUrls: ['https://img.example/1.jpg'],
        }),
      );
    });

    it('omits a non-numeric limit', async () => {
      const { controller, vehiclesService } = createController();

      await controller.searchAuthenticatedCopartInventory({ user: ACTOR }, undefined, 'abc');

      expect(vehiclesService.searchAuthenticatedCopartInventory).toHaveBeenCalledWith(
        ACTOR,
        '',
        undefined,
        undefined,
      );
    });
  });

  describe('authenticated Copart lot detail', () => {
    it('returns the detail with an awaited review and scrape audit', async () => {
      const { controller, vehiclesService, aiInsightsService } = createController();

      const result = await controller.getAuthenticatedCopartLotDetail(
        { user: ACTOR },
        ' 12345678 ',
        'account-1',
      );

      expect(vehiclesService.getAuthenticatedCopartLotDetail).toHaveBeenCalledWith(
        ACTOR,
        '12345678',
        'account-1',
      );
      expect(aiInsightsService.reviewLot).toHaveBeenCalledWith({
        lotNumber: '12345678',
        titleCode: 'SALVAGE',
        estimatedValue: 5000,
        damage: 'Rear',
      });
      expect(result).toEqual(
        expect.objectContaining({
          source: 'authenticated-copart-session',
          aiReview: { review: true },
          scrapeAudit: { audit: true },
        }),
      );
    });
  });
});
