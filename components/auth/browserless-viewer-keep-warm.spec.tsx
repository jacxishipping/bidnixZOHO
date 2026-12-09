import { act, render } from '@testing-library/react';

import { BrowserlessViewerKeepWarm } from './browserless-viewer-keep-warm';

const RENEW_INTERVAL_MS = 4 * 60 * 1000;

const mockGet = jest.fn();
const mockPost = jest.fn();

let mockUser: { id: string; role: string } | null = { id: 'user-1', role: 'broker' };
let mockToken: string | null = 'token';

jest.mock('@/lib/api', () => ({
  get: (...args: unknown[]) => mockGet(...args),
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ user: mockUser, token: mockToken }),
}));

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockUser = { id: 'user-1', role: 'broker' };
  mockToken = 'token';
  mockGet.mockResolvedValue({ data: [] });
  mockPost.mockResolvedValue({ status: 'warming' });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('BrowserlessViewerKeepWarm', () => {
  it('renders nothing', () => {
    const { container } = render(<BrowserlessViewerKeepWarm />);

    expect(container).toBeEmptyDOMElement();
  });

  it('does nothing without a signed-in user', async () => {
    mockUser = null;
    mockToken = null;

    render(<BrowserlessViewerKeepWarm />);
    await flushPromises();

    expect(mockGet).not.toHaveBeenCalled();
  });

  it('does nothing for roles that cannot keep the viewer warm', async () => {
    mockUser = { id: 'user-1', role: 'customer' };

    render(<BrowserlessViewerKeepWarm />);
    await flushPromises();

    expect(mockGet).not.toHaveBeenCalled();
  });

  it('prewarms the default Copart account first and skips unwarmable ones', async () => {
    mockGet.mockResolvedValue({
      data: [
        { id: 'disabled', platform: 'copart', isDefault: true, status: ' Disconnected ' },
        { id: 'iaai', platform: 'iaai', isDefault: true, status: 'active' },
        { id: 'secondary', platform: 'copart', isDefault: false, status: 'ACTIVE' },
        { id: 'revoked', platform: 'copart', isDefault: false, status: 'revoked' },
        { id: 'default', platform: 'copart', isDefault: true, status: 'active' },
      ],
    });

    render(<BrowserlessViewerKeepWarm />);
    await flushPromises();

    expect(mockGet).toHaveBeenCalledWith('/auction-accounts?platform=copart&limit=50&offset=0');
    expect(mockPost.mock.calls).toEqual([
      [
        '/auction-accounts/copart-live/browserless-viewer-session/prewarm',
        { accountId: 'default' },
      ],
      [
        '/auction-accounts/copart-live/browserless-viewer-session/prewarm',
        { accountId: 'secondary' },
      ],
    ]);
  });

  it('keeps prewarming the remaining accounts when one fails', async () => {
    mockGet.mockResolvedValue({
      data: [
        { id: 'first', platform: 'copart', isDefault: true, status: 'active' },
        { id: 'second', platform: 'copart', isDefault: false, status: 'active' },
      ],
    });
    mockPost.mockRejectedValueOnce(new Error('prewarm failed'));

    render(<BrowserlessViewerKeepWarm />);
    await flushPromises();

    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockPost).toHaveBeenLastCalledWith(
      '/auction-accounts/copart-live/browserless-viewer-session/prewarm',
      { accountId: 'second' },
    );
  });

  it('renews on the interval and stops after unmount', async () => {
    const { unmount } = render(<BrowserlessViewerKeepWarm />);
    await flushPromises();
    expect(mockGet).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(RENEW_INTERVAL_MS);
    });
    await flushPromises();
    expect(mockGet).toHaveBeenCalledTimes(2);

    unmount();
    await act(async () => {
      jest.advanceTimersByTime(RENEW_INTERVAL_MS);
    });
    await flushPromises();
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('does not start a second cycle while one is still in flight', async () => {
    let resolveGet: ((value: unknown) => void) | undefined;
    mockGet.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveGet = resolve;
        }),
    );

    render(<BrowserlessViewerKeepWarm />);
    expect(mockGet).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(RENEW_INTERVAL_MS);
    });
    expect(mockGet).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveGet?.({ data: [] });
    });
    await flushPromises();

    await act(async () => {
      jest.advanceTimersByTime(RENEW_INTERVAL_MS);
    });
    await flushPromises();
    expect(mockGet).toHaveBeenCalledTimes(2);
  });
});
