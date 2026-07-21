import { AccessResource } from '../../common/access/access-resource.enum';
import { ACCESS_CONTROL_KEY } from '../../common/decorators/access-control.decorator';

import { VehiclesController } from './vehicles.controller';

describe('VehiclesController', () => {
  it('keeps the authenticated Copart lot import endpoint as a write action', () => {
    const metadata = Reflect.getMetadata(
      ACCESS_CONTROL_KEY,
      VehiclesController.prototype.importCopartLot,
    );

    expect(metadata).toEqual({
      resource: AccessResource.VEHICLE,
      action: 'write',
    });
  });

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
