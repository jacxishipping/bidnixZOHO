import { BrokerWorkspaceController } from './broker-workspace.controller';

const VEHICLE_ID = 'd9b1ac15-8177-42e6-b440-9c1a8f945f73';
const SEARCH_ID = '7e6d5c4b-3a2f-4e1d-8c9b-0a1b2c3d4e5f';

function createController() {
  const service = {
    getWatchlist: jest.fn().mockResolvedValue([]),
    getDealerWatchlist: jest.fn().mockResolvedValue([]),
    addToWatchlist: jest.fn().mockResolvedValue({ id: VEHICLE_ID }),
    removeFromWatchlist: jest.fn().mockResolvedValue({ removed: true }),
    getSavedSearches: jest.fn().mockResolvedValue([]),
    getCustomerSavedSearchesForBroker: jest.fn().mockResolvedValue([]),
    createSavedSearch: jest.fn().mockResolvedValue({ id: SEARCH_ID }),
    updateSavedSearch: jest.fn().mockResolvedValue({ id: SEARCH_ID }),
    deleteSavedSearch: jest.fn().mockResolvedValue({ deleted: true }),
  };

  return { controller: new BrokerWorkspaceController(service as never), service };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('BrokerWorkspaceController', () => {
  it('loads the actor watchlist', async () => {
    const { controller, service } = createController();

    await controller.watchlist(req as any);

    expect(service.getWatchlist).toHaveBeenCalledWith('actor-1');
  });

  it('loads the dealer watchlist for the actor', async () => {
    const { controller, service } = createController();

    await controller.dealerWatchlist(req as any);

    expect(service.getDealerWatchlist).toHaveBeenCalledWith('actor-1');
  });

  it('adds a vehicle to the actor watchlist', async () => {
    const { controller, service } = createController();
    const dto = { vehicleId: VEHICLE_ID };

    await controller.addToWatchlist(req as any, dto as any);

    expect(service.addToWatchlist).toHaveBeenCalledWith('actor-1', dto);
  });

  it('removes a vehicle from the actor watchlist', async () => {
    const { controller, service } = createController();

    await controller.removeFromWatchlist(req as any, VEHICLE_ID);

    expect(service.removeFromWatchlist).toHaveBeenCalledWith('actor-1', VEHICLE_ID);
  });

  it('lists the actor saved searches', async () => {
    const { controller, service } = createController();

    await controller.savedSearches(req as any);

    expect(service.getSavedSearches).toHaveBeenCalledWith('actor-1');
  });

  it('lists customer saved searches visible to the broker', async () => {
    const { controller, service } = createController();

    await controller.customerSavedSearches(req as any);

    expect(service.getCustomerSavedSearchesForBroker).toHaveBeenCalledWith('actor-1');
  });

  it('creates a saved search owned by the actor', async () => {
    const { controller, service } = createController();
    const dto = { name: 'Clean title SUVs', filters: { make: 'Toyota' } };

    await controller.createSavedSearch(req as any, dto as any);

    expect(service.createSavedSearch).toHaveBeenCalledWith('actor-1', dto);
  });

  it('updates a saved search owned by the actor', async () => {
    const { controller, service } = createController();
    const dto = { name: 'Renamed' };

    await controller.updateSavedSearch(req as any, SEARCH_ID, dto as any);

    expect(service.updateSavedSearch).toHaveBeenCalledWith('actor-1', SEARCH_ID, dto);
  });

  it('deletes a saved search owned by the actor', async () => {
    const { controller, service } = createController();

    await controller.deleteSavedSearch(req as any, SEARCH_ID);

    expect(service.deleteSavedSearch).toHaveBeenCalledWith('actor-1', SEARCH_ID);
  });
});
