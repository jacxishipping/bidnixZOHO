import { BrokersController } from './brokers.controller';

describe('BrokersController', () => {
  it('forwards update payload to service with id', async () => {
    const service = {
      update: jest.fn().mockResolvedValue({ id: 'broker-1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new BrokersController(service as never);
    const payload = { userId: '11111111-1111-4111-8111-111111111111' };

    await controller.update('22222222-2222-4222-8222-222222222222', payload);

    expect(service.update).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222', payload);
  });

  it('returns success message on delete', async () => {
    const service = {
      update: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new BrokersController(service as never);
    const response = await controller.remove('33333333-3333-4333-8333-333333333333');

    expect(service.remove).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333');
    expect(response).toEqual({ message: 'Broker deleted successfully' });
  });
});
