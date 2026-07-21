import { Role } from '../../common/enums/role.enum';

import { DealersController } from './dealers.controller';

describe('DealersController', () => {
  it('passes the authenticated actor into the service when listing dealers', async () => {
    const service = {
      findAll: jest.fn().mockResolvedValue({ data: [], total: 0, limit: 10, offset: 0 }),
    };

    const controller = new DealersController(service as never);
    const query = { limit: 10, offset: 0 };
    const req = {
      user: {
        id: 'dealer-owner-1',
        email: 'dealer@example.com',
        role: Role.DEALER,
      },
    };

    await controller.findAll(req, query as never);

    expect(service.findAll).toHaveBeenCalledWith(query, req.user);
  });
});
