import { InvoicesController } from './invoices.controller';

const INVOICE_ID = '7e6d5c4b-3a2f-4e1d-8c9b-0a1b2c3d4e5f';

function createController() {
  const service = {
    create: jest.fn().mockResolvedValue({ id: INVOICE_ID }),
    findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findAllForUser: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findOne: jest.fn().mockResolvedValue({ id: INVOICE_ID }),
    update: jest.fn().mockResolvedValue({ id: INVOICE_ID }),
    sendStatementEmail: jest.fn().mockResolvedValue({ sent: true }),
  };

  return { controller: new InvoicesController(service as never), service };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('InvoicesController', () => {
  it('creates an invoice', async () => {
    const { controller, service } = createController();
    const dto = { customerId: INVOICE_ID, total: 1500 };

    await controller.create(dto as any);

    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it('lists invoices with the query and actor', async () => {
    const { controller, service } = createController();
    const query = { status: 'UNPAID', limit: 20 };

    await controller.findAll(req as any, query as any);

    expect(service.findAll).toHaveBeenCalledWith(query, req.user);
  });

  it('lists the actor own invoices by user id', async () => {
    const { controller, service } = createController();
    const query = { limit: 5 };

    await controller.findMine(req as any, query as any);

    expect(service.findAllForUser).toHaveBeenCalledWith('actor-1', query);
  });

  it('scopes a single invoice lookup to the actor', async () => {
    const { controller, service } = createController();

    await controller.findOne(req as any, INVOICE_ID);

    expect(service.findOne).toHaveBeenCalledWith(INVOICE_ID, req.user);
  });

  it('updates an invoice with the actor as editor', async () => {
    const { controller, service } = createController();
    const dto = { status: 'PAID' };

    await controller.update(req as any, INVOICE_ID, dto as any);

    expect(service.update).toHaveBeenCalledWith(INVOICE_ID, dto, 'actor-1');
  });

  it('sends the statement email to an explicit recipient', async () => {
    const { controller, service } = createController();

    const result = await controller.sendEmail(req as any, INVOICE_ID, {
      recipientEmail: 'customer@example.com',
    });

    expect(service.sendStatementEmail).toHaveBeenCalledWith(
      INVOICE_ID,
      req.user,
      'customer@example.com',
    );
    expect(result).toEqual({ sent: true });
  });

  it('omits the recipient when no body is provided', async () => {
    const { controller, service } = createController();

    await controller.sendEmail(req as any, INVOICE_ID);

    expect(service.sendStatementEmail).toHaveBeenCalledWith(INVOICE_ID, req.user, undefined);
  });
});
