import { PaymentsController } from './payments.controller';

const PAYMENT_ID = '7e6d5c4b-3a2f-4e1d-8c9b-0a1b2c3d4e5f';

function createController() {
  const service = {
    create: jest.fn().mockResolvedValue({ id: PAYMENT_ID }),
    findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findAllForUser: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findOne: jest.fn().mockResolvedValue({ id: PAYMENT_ID }),
    updateStatus: jest.fn().mockResolvedValue({ id: PAYMENT_ID, status: 'COMPLETED' }),
  };

  return { controller: new PaymentsController(service as never), service };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('PaymentsController', () => {
  it('creates a payment', async () => {
    const { controller, service } = createController();
    const dto = { invoiceId: PAYMENT_ID, amount: 2500 };

    await controller.create(dto as any);

    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it('lists payments with the query and actor', async () => {
    const { controller, service } = createController();
    const query = { status: 'PENDING', limit: 10 };

    await controller.findAll(req as any, query as any);

    expect(service.findAll).toHaveBeenCalledWith(query, req.user);
  });

  it('lists the actor own payments by user id', async () => {
    const { controller, service } = createController();
    const query = { limit: 5 };

    await controller.findMine(req as any, query as any);

    expect(service.findAllForUser).toHaveBeenCalledWith('actor-1', query);
  });

  it('scopes a single payment lookup to the actor', async () => {
    const { controller, service } = createController();

    await controller.findOne(req as any, PAYMENT_ID);

    expect(service.findOne).toHaveBeenCalledWith(PAYMENT_ID, req.user);
  });

  it('updates the payment status with the actor', async () => {
    const { controller, service } = createController();
    const dto = { status: 'COMPLETED' };

    await controller.updateStatus(req as any, PAYMENT_ID, dto as any);

    expect(service.updateStatus).toHaveBeenCalledWith(PAYMENT_ID, dto, req.user);
  });
});
