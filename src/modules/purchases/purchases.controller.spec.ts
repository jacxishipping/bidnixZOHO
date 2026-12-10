import { PurchasesController } from './purchases.controller';

const PURCHASE_ID = '7e6d5c4b-3a2f-4e1d-8c9b-0a1b2c3d4e5f';

function createController() {
  const service = {
    create: jest.fn().mockResolvedValue({ id: PURCHASE_ID }),
    findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findAllForUser: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findOne: jest.fn().mockResolvedValue({ id: PURCHASE_ID }),
    update: jest.fn().mockResolvedValue({ id: PURCHASE_ID }),
    remove: jest.fn().mockResolvedValue({ id: PURCHASE_ID }),
  };

  return { controller: new PurchasesController(service as never), service };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('PurchasesController', () => {
  it('creates a purchase with the actor', async () => {
    const { controller, service } = createController();
    const dto = { vehicleId: PURCHASE_ID, purchasePrice: 12000 };

    await controller.create(req as any, dto as any);

    expect(service.create).toHaveBeenCalledWith(dto, req.user);
  });

  it('lists purchases with the query and actor', async () => {
    const { controller, service } = createController();
    const query = { status: 'PENDING', limit: 10 };

    await controller.findAll(req as any, query as any);

    expect(service.findAll).toHaveBeenCalledWith(query, req.user);
  });

  it('lists the actor own purchases by user id', async () => {
    const { controller, service } = createController();
    const query = { limit: 5 };

    await controller.findMyPurchases(req as any, query as any);

    expect(service.findAllForUser).toHaveBeenCalledWith('actor-1', query);
  });

  it('scopes a single purchase lookup to the actor', async () => {
    const { controller, service } = createController();

    await controller.findOne(req as any, PURCHASE_ID);

    expect(service.findOne).toHaveBeenCalledWith(PURCHASE_ID, req.user);
  });

  it('updates a purchase by id', async () => {
    const { controller, service } = createController();

    await controller.update(PURCHASE_ID);

    expect(service.update).toHaveBeenCalledWith(PURCHASE_ID);
  });

  it('removes a purchase by id', async () => {
    const { controller, service } = createController();

    await controller.remove(PURCHASE_ID);

    expect(service.remove).toHaveBeenCalledWith(PURCHASE_ID);
  });
});
