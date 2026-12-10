import { AuctionAccountAccessGrantsController } from './auction-account-access-grants.controller';

const GRANT_ID = 'a5f0b2c3-1d2e-4f5a-9b8c-7d6e5f4a3b2c';

function createController() {
  const service = {
    create: jest.fn().mockResolvedValue({ id: GRANT_ID }),
    findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    assignmentMatrix: jest.fn().mockResolvedValue({ rows: [] }),
    findOne: jest.fn().mockResolvedValue({ id: GRANT_ID }),
    update: jest.fn().mockResolvedValue({ id: GRANT_ID }),
    revoke: jest.fn().mockResolvedValue({ id: GRANT_ID, status: 'REVOKED' }),
    suspend: jest.fn().mockResolvedValue({ id: GRANT_ID, status: 'SUSPENDED' }),
    reinstate: jest.fn().mockResolvedValue({ id: GRANT_ID, status: 'ACTIVE' }),
  };

  return { controller: new AuctionAccountAccessGrantsController(service as never), service };
}

const req = { user: { id: 'actor-1', email: 'admin@bidnix.test', role: 'admin' } };

describe('AuctionAccountAccessGrantsController', () => {
  it('creates a grant with the authenticated actor as creator', async () => {
    const { controller, service } = createController();
    const dto = { auctionAccountId: GRANT_ID, userId: GRANT_ID };

    const result = await controller.create(req as any, dto as any);

    expect(service.create).toHaveBeenCalledWith(dto, 'actor-1');
    expect(result).toEqual({ id: GRANT_ID });
  });

  it('lists grants with the query and the actor', async () => {
    const { controller, service } = createController();
    const query = { auctionAccountId: GRANT_ID, limit: 10 };

    await controller.findAll(req as any, query as any);

    expect(service.findAll).toHaveBeenCalledWith(query, req.user);
  });

  it('returns the assignment matrix for the actor', async () => {
    const { controller, service } = createController();

    const result = await controller.matrix(req as any);

    expect(service.assignmentMatrix).toHaveBeenCalledWith(req.user);
    expect(result).toEqual({ rows: [] });
  });

  it('scopes a single grant lookup to the actor', async () => {
    const { controller, service } = createController();

    await controller.findOne(req as any, GRANT_ID);

    expect(service.findOne).toHaveBeenCalledWith(GRANT_ID, req.user);
  });

  it('updates a grant with the actor as the last editor', async () => {
    const { controller, service } = createController();
    const dto = { status: 'SUSPENDED' };

    await controller.update(req as any, GRANT_ID, dto as any);

    expect(service.update).toHaveBeenCalledWith(GRANT_ID, dto, 'actor-1');
  });

  it.each(['revoke', 'suspend', 'reinstate'] as const)(
    'forwards %s with the grant id and actor',
    async (action) => {
      const { controller, service } = createController();

      await controller[action](req as any, GRANT_ID);

      expect(service[action]).toHaveBeenCalledWith(GRANT_ID, 'actor-1');
    },
  );
});
