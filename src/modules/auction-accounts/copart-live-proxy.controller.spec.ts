import { CopartLiveProxyController } from './copart-live-proxy.controller';

describe('CopartLiveProxyController', () => {
  it('forwards the session id, request and response to the proxy service', () => {
    const proxyHttp = jest.fn();
    const controller = new CopartLiveProxyController({ proxyHttp } as never);
    const req = { method: 'GET', url: '/auction-accounts/copart-live/proxy/sess-1' };
    const res = { writableEnded: false };

    controller.proxyHttp('sess-1', req as any, res as any);

    expect(proxyHttp).toHaveBeenCalledWith('sess-1', req, res);
  });

  it('returns the service result', () => {
    const proxyHttp = jest.fn().mockReturnValue('streamed');
    const controller = new CopartLiveProxyController({ proxyHttp } as never);

    const result = controller.proxyHttp('sess-1', {} as any, {} as any);

    expect(result).toBe('streamed');
  });
});
