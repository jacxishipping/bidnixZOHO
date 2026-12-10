import { BadRequestException } from '@nestjs/common';

import { PublicVehiclesController } from './public-vehicles.controller';

function createController() {
  const vehiclesService = {
    searchPublicCopartInventory: jest.fn().mockResolvedValue({ results: [] }),
    getPublicCopartLotDetail: jest.fn().mockResolvedValue({ lotNumber: '123' }),
  };

  return { controller: new PublicVehiclesController(vehiclesService as never), vehiclesService };
}

describe('PublicVehiclesController', () => {
  it('rejects an empty search query', () => {
    const { controller, vehiclesService } = createController();

    expect(() => controller.searchCopartInventory('   ')).toThrow(BadRequestException);
    expect(() => controller.searchCopartInventory()).toThrow(BadRequestException);
    expect(vehiclesService.searchPublicCopartInventory).not.toHaveBeenCalled();
  });

  it('trims the query and parses the limit', async () => {
    const { controller, vehiclesService } = createController();

    await controller.searchCopartInventory('  honda civic ', '25');

    expect(vehiclesService.searchPublicCopartInventory).toHaveBeenCalledWith('honda civic', 25);
  });

  it('drops a non-numeric limit', async () => {
    const { controller, vehiclesService } = createController();

    await controller.searchCopartInventory('honda civic', 'ten');

    expect(vehiclesService.searchPublicCopartInventory).toHaveBeenCalledWith(
      'honda civic',
      undefined,
    );
  });

  it('rejects an empty lot number', () => {
    const { controller, vehiclesService } = createController();

    expect(() => controller.getCopartLotDetail('')).toThrow(BadRequestException);
    expect(vehiclesService.getPublicCopartLotDetail).not.toHaveBeenCalled();
  });

  it('trims the lot number before lookup', async () => {
    const { controller, vehiclesService } = createController();

    const result = await controller.getCopartLotDetail(' 123 ');

    expect(vehiclesService.getPublicCopartLotDetail).toHaveBeenCalledWith('123');
    expect(result).toEqual({ lotNumber: '123' });
  });
});
