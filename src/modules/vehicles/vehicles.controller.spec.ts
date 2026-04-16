import { VehiclesController } from './vehicles.controller';

describe('VehiclesController', () => {
  it('returns success message when deleting a vehicle', async () => {
    const service = {
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new VehiclesController(service as never);

    const response = await controller.remove('11111111-1111-4111-8111-111111111111');

    expect(service.remove).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
    expect(response).toEqual({ message: 'Vehicle deleted successfully' });
  });
});
