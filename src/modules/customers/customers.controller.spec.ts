import { CustomersController } from './customers.controller';

describe('CustomersController', () => {
  it('forwards update payload to service with id', async () => {
    const service = {
      update: jest.fn().mockResolvedValue({ id: 'customer-1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new CustomersController(service as never);
    const payload = { dealerId: '11111111-1111-4111-8111-111111111111' };
    const req = { user: { id: 'actor-1', email: 'a@b.com', role: 'dealer' } };

    await controller.update(req as any, '22222222-2222-4222-8222-222222222222', payload as any);

    expect(service.update).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222', payload, 'actor-1');
  });

  it('returns success message on delete', async () => {
    const service = {
      update: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const controller = new CustomersController(service as never);
    const req = { user: { id: 'actor-1', email: 'a@b.com', role: 'dealer' } };
    const response = await controller.remove(req as any, '33333333-3333-4333-8333-333333333333');

    expect(service.remove).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333', 'actor-1');
    expect(response).toEqual({ message: 'Customer deleted successfully' });
  });
});
