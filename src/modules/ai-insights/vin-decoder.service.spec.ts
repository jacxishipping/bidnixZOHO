import { BadRequestException } from '@nestjs/common';

import { VinDecoderService } from './vin-decoder.service';

describe('VinDecoderService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects invalid VIN formats', async () => {
    const service = new VinDecoderService();
    await expect(service.decodeVin('SHORTVIN')).rejects.toThrow(BadRequestException);
    await expect(service.decodeVin('1HGCM82633A00435O')).rejects.toThrow(BadRequestException);
  });

  it('decodes a valid 17-character VIN via NHTSA vPIC and caches it in Redis', async () => {
    const redisCache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        Results: [
          {
            ModelYear: '2022',
            Make: 'TOYOTA',
            Model: 'Camry',
            Trim: 'SE',
            BodyClass: 'Sedan/Saloon',
            DriveType: 'FWD',
            FuelTypePrimary: 'Gasoline',
            EngineCylinders: '4',
            DisplacementL: '2.5',
            PlantCountry: 'UNITED STATES (USA)',
          },
        ],
      }),
    } as Response);

    const service = new VinDecoderService(redisCache as never);
    const result = await service.decodeVin('4t1g11ak1nu123456');

    expect(result.vin).toBe('4T1G11AK1NU123456');
    expect(result.year).toBe(2022);
    expect(result.make).toBe('TOYOTA');
    expect(result.model).toBe('Camry');
    expect(result.cached).toBe(false);
    expect(redisCache.set).toHaveBeenCalledWith(
      'nhtsa:vin:4T1G11AK1NU123456',
      expect.any(String),
      7 * 24 * 60 * 60,
    );
  });
});

