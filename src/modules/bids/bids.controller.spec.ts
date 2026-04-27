import { BidsController } from './bids.controller';

describe('BidsController', () => {
  it('forwards list query with actor to service', async () => {
    const service = {
      create: jest.fn(),
      findAll: jest.fn().mockResolvedValue({ data: [], total: 0, limit: 10, offset: 0 }),
      findAllForUser: jest.fn(),
      findOne: jest.fn(),
      updateStatus: jest.fn(),
    };

    const controller = new BidsController(service as never);
    const req = { user: { id: 'actor-1', email: 'a@b.com', role: 'broker' } };
    const query = { brokerId: 'broker-1' };

    await controller.findAll(req as any, query as any);

    expect(service.findAll).toHaveBeenCalledWith(query, req.user);
  });
});
