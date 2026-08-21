import { AuctionAccountsController } from './auction-accounts.controller';

describe('AuctionAccountsController', () => {
  it('queues an initial Copart sync after background account setup succeeds', async () => {
    const auctionAccountsService = {
      create: jest.fn().mockResolvedValue({ id: 'account-1', platform: 'copart' }),
      startSetup: jest.fn().mockResolvedValue(undefined),
    };
    const copartSessionService = {
      runForAccount: jest.fn().mockResolvedValue({ authenticated: true }),
    };
    const queueService = {
      enqueueSync: jest.fn().mockResolvedValue({ jobId: 'sync-account-1', status: 'queued' }),
    };
    const controller = new AuctionAccountsController(
      auctionAccountsService as never,
      copartSessionService as never,
      queueService as never,
    );
    const req = { user: { id: 'dealer-1', email: 'dealer@example.com', role: 'dealer' } };

    await controller.create(
      {
        dealerId: 'dealer-1',
        platform: 'copart',
        email: 'copart@example.com',
        password: 'secret',
      } as any,
      req as any,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(copartSessionService.runForAccount).toHaveBeenCalledWith('account-1', req.user, {
      loginOnly: true,
    });
    expect(queueService.enqueueSync).toHaveBeenCalledWith({
      accountId: 'account-1',
      actor: req.user,
      source: 'manual',
    });
  });
});
