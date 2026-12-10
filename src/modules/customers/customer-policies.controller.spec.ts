import { CustomerPoliciesController } from './customer-policies.controller';

const POLICY_ID = '7e6d5c4b-3a2f-4e1d-8c9b-0a1b2c3d4e5f';

function createController() {
  const service = {
    upsert: jest.fn().mockResolvedValue({ id: POLICY_ID }),
    findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findOne: jest.fn().mockResolvedValue({ id: POLICY_ID }),
  };

  return { controller: new CustomerPoliciesController(service as never), service };
}

const req = { user: { id: 'actor-1', email: 'admin@bidnix.test', role: 'admin' } };

describe('CustomerPoliciesController', () => {
  it('upserts a policy with the actor as editor', async () => {
    const { controller, service } = createController();
    const dto = { customerId: POLICY_ID, creditLimit: 50000 };

    await controller.upsert(req as any, dto as any);

    expect(service.upsert).toHaveBeenCalledWith(dto, 'actor-1');
  });

  it('lists policies with the query', async () => {
    const { controller, service } = createController();
    const query = { customerId: POLICY_ID };

    await controller.findAll(query as any);

    expect(service.findAll).toHaveBeenCalledWith(query);
  });

  it('loads a single policy by id', async () => {
    const { controller, service } = createController();

    const result = await controller.findOne(POLICY_ID);

    expect(service.findOne).toHaveBeenCalledWith(POLICY_ID);
    expect(result).toEqual({ id: POLICY_ID });
  });
});
