/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { useCopartWebviewSession } from './useCopartWebviewSession';

jest.mock(
  '@/lib/api',
  () => ({
    API_BASE_URL: 'https://api.bidnix.io/api',
    post: jest.fn(),
    SOCKET_BASE_URL_CANDIDATES: ['https://api.bidnix.io'],
  }),
  { virtual: true },
);

const api = jest.requireMock('@/lib/api') as { post: jest.Mock };

const baseSession = {
  accountId: 'acc-1',
  dealerId: 'dealer-1',
  platform: 'copart' as const,
  targetUrl: 'https://www.copart.com/lot/123',
  proxyUrl: '',
  upstreamReferer: null,
  proxySessionId: 'proxy-1',
  lotNumber: '123',
  vehicleId: null,
  loginMode: 'cached' as const,
  cookieExpiresAt: null,
  cookieHeader: 'a=b',
  yardNumber: null,
  lane: null,
  cookies: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  api.post.mockResolvedValue(baseSession);
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

describe('useCopartWebviewSession', () => {
  it('does not request a session without an account id', async () => {
    const { result } = renderHook(() => useCopartWebviewSession({ lotNumber: '123' }));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(api.post).not.toHaveBeenCalled();
    expect(result.current.sessionData).toBeNull();
    expect(result.current.error).toMatch(/missing the account or destination/);
  });

  it('stays silent when disabled', async () => {
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123', enabled: false }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(api.post).not.toHaveBeenCalled();
    expect(result.current.error).toBe('');
  });

  it('requests a session for a lot and builds the proxy url', async () => {
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123' }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());

    expect(api.post).toHaveBeenCalledWith('/auction-accounts/copart-live/webview-session', {
      accountId: 'acc-1',
      lotNumber: '123',
    });
    expect(result.current.sessionData?.proxyUrl).toBe(
      'https://api.bidnix.io/api/auction-accounts/copart-live/proxy/proxy-1?url=https%3A%2F%2Fwww.copart.com%2Flot%2F123',
    );
    expect(result.current.error).toBe('');
  });

  it('parses yard and lane from the target url and sends them', async () => {
    const { result } = renderHook(() =>
      useCopartWebviewSession({
        accountId: 'acc-1',
        targetUrl: 'https://www.copart.com/auction?auctionId=55&lane=A',
      }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());

    expect(api.post).toHaveBeenCalledWith('/auction-accounts/copart-live/webview-session', {
      accountId: 'acc-1',
      targetUrl: 'https://www.copart.com/auction?auctionId=55&lane=A',
      yardNumber: '55',
      lane: 'A',
    });
  });

  it('parses yard and lane from auctionDetails when ids are absent', async () => {
    const { result } = renderHook(() =>
      useCopartWebviewSession({
        accountId: 'acc-1',
        targetUrl: 'https://www.copart.com/auction?auctionDetails=77-B',
      }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());

    expect(api.post).toHaveBeenCalledWith(
      '/auction-accounts/copart-live/webview-session',
      expect.objectContaining({ yardNumber: '77', lane: 'B' }),
    );
  });

  it('fills missing yard and lane on the response from the target url', async () => {
    api.post.mockResolvedValue({
      ...baseSession,
      targetUrl: 'https://www.copart.com/x?auctionId=9&lane=C',
    });
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123' }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());

    expect(result.current.sessionData).toMatchObject({ yardNumber: '9', lane: 'C' });
  });

  it('retries without auto-join fields when the backend rejects them', async () => {
    api.post
      .mockRejectedValueOnce(new Error('property lane should not exist'))
      .mockResolvedValueOnce(baseSession);
    const { result } = renderHook(() =>
      useCopartWebviewSession({
        accountId: 'acc-1',
        targetUrl: 'https://www.copart.com/auction?auctionId=55&lane=A',
      }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());

    expect(api.post).toHaveBeenCalledTimes(2);
    expect(api.post.mock.calls[1][1]).toEqual({
      accountId: 'acc-1',
      targetUrl: 'https://www.copart.com/auction?auctionId=55&lane=A',
    });
  });

  it('surfaces request errors', async () => {
    api.post.mockRejectedValue(new Error('Copart credentials expired'));
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123' }),
    );

    await waitFor(() => expect(result.current.error).toBe('Copart credentials expired'));

    expect(result.current.sessionData).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('falls back to a generic error message', async () => {
    api.post.mockRejectedValue({});
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123' }),
    );

    await waitFor(() =>
      expect(result.current.error).toBe('Failed to prepare a secure Copart session.'),
    );
  });

  it('reloads on demand', async () => {
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123' }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());
    expect(api.post).toHaveBeenCalledTimes(1);

    act(() => result.current.reload());

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
  });

  it('recovers an expired proxy session once, then respects the cooldown', async () => {
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123' }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());

    let recovered = false;
    act(() => {
      recovered = result.current.recoverExpiredProxySession();
    });
    expect(recovered).toBe(true);
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));

    act(() => {
      recovered = result.current.recoverExpiredProxySession();
    });
    expect(recovered).toBe(false);
  });

  it('triggers auto-join once the adapter is ready', async () => {
    api.post.mockResolvedValue({ ...baseSession, yardNumber: '55', lane: 'A' });
    const triggerJoin = jest.fn();
    const webViewRef = { current: { triggerJoin } };
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123', webViewRef }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());

    act(() => result.current.handleCopartAdapterReady());
    expect(triggerJoin).toHaveBeenCalledWith({ yardNumber: '55', lane: 'A' });

    act(() => result.current.handleAutoJoinDone());
    act(() => result.current.handleCopartAdapterReady());
    expect(triggerJoin).toHaveBeenCalledTimes(1);
  });

  it('does not auto-join without yard or lane details', async () => {
    const triggerJoin = jest.fn();
    const webViewRef = { current: { triggerJoin } };
    const { result } = renderHook(() =>
      useCopartWebviewSession({ accountId: 'acc-1', lotNumber: '123', webViewRef }),
    );

    await waitFor(() => expect(result.current.sessionData).not.toBeNull());

    act(() => result.current.handleCopartAdapterReady());

    expect(triggerJoin).not.toHaveBeenCalled();
  });
});
