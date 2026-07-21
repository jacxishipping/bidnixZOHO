import { BrokersController } from './brokers.controller';

describe('BrokersController', () => {
  it('passes the authenticated actor into the service when listing brokers', async () => {
    const service = {
      findAll: jest.fn().mockResolvedValue({ data: [], total: 0, limit: 10, offset: 0 }),
      update: jest.fn(),
      remove: jest.fn(),
    };

    const controller = new BrokersController(service as never);
    const query = { limit: 10, offset: 0 };
    const req = { user: { id: 'actor-1', email: 'a@b.com', role: 'dealer' } };

    await controller.findAll(req as any, query as any);

    expect(service.findAll).toHaveBeenCalledWith(query, req.user);
  });

  it('passes the authenticated actor into the service when loading a broker', async () => {
    const service = {
      findOne: jest.fn().mockResolvedValue({ id: 'broker-1' }),
      findAll: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };

    const controller = new BrokersController(service as never);
    const req = { user: { id: 'actor-1', email: 'a@b.com', role: 'dealer' } };

    await controller.findOne(req as any, '22222222-2222-4222-8222-222222222222');

    expect(service.findOne).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222', req.user);
  });

  it('forwards update payload to service with id', async () => {
    const service = {
      findAll: jest.fn(),
      update: jest.fn().mockResolvedValue({ id: 'broker-1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new BrokersController(service as never);
    const payload = { userId: '11111111-1111-4111-8111-111111111111' };
    const req = { user: { id: 'actor-1', email: 'a@b.com', role: 'dealer' } };

    await controller.update(req as any, '22222222-2222-4222-8222-222222222222', payload as any);

    expect(service.update).toHaveBeenCalledWith(
      '22222222-2222-4222-8222-222222222222',
      payload,
      'actor-1',
    );
  });

  it('returns success message on delete', async () => {
    const service = {
      findAll: jest.fn(),
      update: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new BrokersController(service as never);
    const req = { user: { id: 'actor-1', email: 'a@b.com', role: 'dealer' } };
    const response = await controller.remove(req as any, '33333333-3333-4333-8333-333333333333');

    expect(service.remove).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333', 'actor-1');
    expect(response).toEqual({ message: 'Broker deleted successfully' });
  });
});
