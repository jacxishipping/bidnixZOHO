import { ViewerAuctionAccountsController } from './viewer-auction-accounts.controller';

function createController() {
  const viewerService = {
    streamFrames: jest.fn().mockResolvedValue(undefined),
    streamStatus: jest.fn(),
    interact: jest.fn().mockResolvedValue({ ok: true }),
  };
  const copartSessionService = {
    getBrowserlessViewerSessionForActor: jest.fn().mockResolvedValue({ sessionId: 'sess-1' }),
    prewarmBrowserlessViewerSessionForActor: jest.fn().mockResolvedValue({ warmed: true }),
    copartLiveBrowserlessViewerService: viewerService,
  };

  return {
    controller: new ViewerAuctionAccountsController(copartSessionService as never),
    copartSessionService,
    viewerService,
  };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('ViewerAuctionAccountsController', () => {
  it('requests a browserless viewer session for the actor', async () => {
    const { controller, copartSessionService } = createController();
    const dto = { auctionAccountId: 'd9b1ac15-8177-42e6-b440-9c1a8f945f73', lotNumber: '123' };

    const result = await controller.getCopartBrowserlessViewerSession(dto as any, req as any);

    expect(copartSessionService.getBrowserlessViewerSessionForActor).toHaveBeenCalledWith(
      dto,
      req.user,
    );
    expect(result).toEqual({ sessionId: 'sess-1' });
  });

  it('prewarms a browserless viewer session for the actor', async () => {
    const { controller, copartSessionService } = createController();
    const dto = { auctionAccountId: 'd9b1ac15-8177-42e6-b440-9c1a8f945f73' };

    const result = await controller.prewarmCopartBrowserlessViewerSession(dto as any, req as any);

    expect(copartSessionService.prewarmBrowserlessViewerSessionForActor).toHaveBeenCalledWith(
      dto,
      req.user,
    );
    expect(result).toEqual({ warmed: true });
  });

  it('streams viewer frames into the response', async () => {
    const { controller, viewerService } = createController();
    const res = { setHeader: jest.fn() };

    await controller.getCopartBrowserlessViewerFrame('sess-1', res as any);

    expect(viewerService.streamFrames).toHaveBeenCalledWith('sess-1', res);
  });

  it('streams viewer status into the response', () => {
    const { controller, viewerService } = createController();
    const res = { setHeader: jest.fn() };

    controller.getCopartBrowserlessViewerStatus('sess-1', res as any);

    expect(viewerService.streamStatus).toHaveBeenCalledWith('sess-1', res);
  });

  it('forwards viewer interactions for a session', async () => {
    const { controller, viewerService } = createController();
    const dto = { type: 'click', x: 10, y: 20 };

    const result = await controller.sendCopartBrowserlessViewerInteraction('sess-1', dto as any);

    expect(viewerService.interact).toHaveBeenCalledWith('sess-1', dto);
    expect(result).toEqual({ ok: true });
  });
});
