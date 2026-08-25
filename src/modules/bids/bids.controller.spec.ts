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

  it('forwards a pre-bid creation request with its authenticated actor', async () => {
    const service = { create: jest.fn().mockResolvedValue({ id: 'bid-1' }) };
    const controller = new BidsController(service as never);
    const req = { user: { id: 'actor-1', email: 'a@b.com', role: 'broker' } };
    const dto = { vehicleId: 'd9b1ac15-8177-42e6-b440-9c1a8f945f73', amount: 5000 };

    await controller.create(dto, req as any);

    expect(service.create).toHaveBeenCalledWith(dto, req.user);
  });
});
