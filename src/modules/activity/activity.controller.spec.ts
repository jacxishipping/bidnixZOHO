import { Role } from '../../common/enums/role.enum';

import { ActivityController } from './activity.controller';

describe('ActivityController', () => {
  it('passes the authenticated actor into the service when listing activity', async () => {
    const service = {
      findAll: jest.fn().mockResolvedValue({ data: [], total: 0, limit: 10, offset: 0 }),
    };

    const controller = new ActivityController(service as never);
    const query = { limit: 10, offset: 0 };
    const req = {
      user: {
        id: 'broker-user-1',
        email: 'broker@example.com',
        role: Role.BROKER,
      },
    };

    await controller.findAll(req, query);

    expect(service.findAll).toHaveBeenCalledWith(query, req.user);
  });
});
