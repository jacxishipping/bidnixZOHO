import { UsersController } from './users.controller';

const USER_ID = '7e6d5c4b-3a2f-4e1d-8c9b-0a1b2c3d4e5f';

function createController() {
  const service = {
    findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    create: jest.fn().mockResolvedValue({ id: USER_ID }),
    remove: jest.fn().mockResolvedValue({ message: 'User deleted' }),
    verifyUser: jest.fn().mockResolvedValue({ id: USER_ID, verified: true }),
    suspend: jest.fn().mockResolvedValue({ id: USER_ID, status: 'SUSPENDED' }),
    reactivate: jest.fn().mockResolvedValue({ id: USER_ID, status: 'ACTIVE' }),
    archive: jest.fn().mockResolvedValue({ id: USER_ID, status: 'ARCHIVED' }),
    revokeSessions: jest.fn().mockResolvedValue({ revoked: 2 }),
    forcePasswordChange: jest.fn().mockResolvedValue({ id: USER_ID }),
    update: jest.fn().mockResolvedValue({ id: USER_ID }),
  };

  return { controller: new UsersController(service as never), service };
}

const req = { user: { id: 'admin-1', email: 'admin@bidnix.test', role: 'admin' } };

describe('UsersController', () => {
  it('lists users with the query', async () => {
    const { controller, service } = createController();
    const query = { role: 'broker', limit: 20 };

    await controller.findAll(query as any);

    expect(service.findAll).toHaveBeenCalledWith(query);
  });

  it('verifies a user without an actor', async () => {
    const { controller, service } = createController();

    await controller.verify(USER_ID);

    expect(service.verifyUser).toHaveBeenCalledWith(USER_ID);
  });

  it.each(['suspend', 'reactivate', 'archive', 'revokeSessions', 'forcePasswordChange'] as const)(
    'forwards %s with the target user and the acting admin',
    async (action) => {
      const { controller, service } = createController();

      await controller[action](req as any, USER_ID);

      expect(service[action]).toHaveBeenCalledWith(USER_ID, req.user);
    },
  );

  it('updates a user with the actor', async () => {
    const { controller, service } = createController();
    const dto = { role: 'admin' };

    await controller.update(req as any, USER_ID, dto as any);

    expect(service.update).toHaveBeenCalledWith(USER_ID, dto, req.user);
  });

  it('creates a user with the dto and the acting admin', async () => {
    const { controller, service } = createController();
    const dto = {
      name: 'New User',
      email: 'new@bidnix.test',
      password: 'secret123',
      role: 'broker',
    };

    await controller.create(req as any, dto as any);

    expect(service.create).toHaveBeenCalledWith(dto, req.user);
  });

  it('deletes a user with the acting admin', async () => {
    const { controller, service } = createController();

    await controller.remove(req as any, USER_ID);

    expect(service.remove).toHaveBeenCalledWith(USER_ID, req.user);
  });
});
