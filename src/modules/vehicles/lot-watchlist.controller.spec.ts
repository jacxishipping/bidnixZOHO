import { LotWatchlistController } from './lot-watchlist.controller';

function createController() {
  const vehiclesService = {
    getLotWatchlist: jest.fn().mockResolvedValue([]),
    saveLotWatchlistItem: jest.fn().mockResolvedValue({ lotNumber: '123' }),
    removeLotWatchlistItem: jest.fn().mockResolvedValue({ removed: true }),
  };

  return { controller: new LotWatchlistController(vehiclesService as never), vehiclesService };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('LotWatchlistController', () => {
  it('lists the actor watchlist for a scope', async () => {
    const { controller, vehiclesService } = createController();

    await controller.findAll(req as any, 'dealer');

    expect(vehiclesService.getLotWatchlist).toHaveBeenCalledWith(req.user, 'dealer');
  });

  it('saves a watchlist item for the actor', async () => {
    const { controller, vehiclesService } = createController();
    const dto = { lotNumber: '123', platform: 'copart' };

    await controller.save(req as any, dto as any);

    expect(vehiclesService.saveLotWatchlistItem).toHaveBeenCalledWith(req.user, dto);
  });

  it('removes a watchlist item by lot number and platform', async () => {
    const { controller, vehiclesService } = createController();

    await controller.remove(req as any, '123', 'copart');

    expect(vehiclesService.removeLotWatchlistItem).toHaveBeenCalledWith(req.user, '123', 'copart');
  });
});
