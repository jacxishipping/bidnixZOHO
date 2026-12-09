import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { BrowserlessAuctionFrame } from './browserless-auction-frame';

class MockEventSource {
  static instances: MockEventSource[] = [];

  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  close = jest.fn();

  constructor(
    readonly url: string,
    readonly init?: EventSourceInit,
  ) {
    MockEventSource.instances.push(this);
  }
}

const baseProps = {
  viewerDevtoolsPath: '/viewer/devtools',
  viewerDebuggerVersion: '1',
  viewerWebSocketPath: '/viewer/ws',
  viewerFramePath: '/viewer/frame',
  viewerInteractionPath: '/viewer/interaction',
  viewerStatusPath: '/viewer/status',
};

const fetchMock = jest.fn();

function loadFrame() {
  const image = screen.getByAltText('Live Copart view');
  Object.defineProperty(image, 'naturalWidth', { value: 1280, configurable: true });
  Object.defineProperty(image, 'naturalHeight', { value: 720, configurable: true });
  fireEvent.load(image);
  return image;
}

describe('BrowserlessAuctionFrame', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    MockEventSource.instances = [];
    fetchMock.mockResolvedValue({ ok: true });
    Object.defineProperty(global, 'EventSource', {
      value: MockEventSource,
      configurable: true,
    });
    Object.defineProperty(global, 'fetch', { value: fetchMock, configurable: true });
    jest.spyOn(window, 'open').mockImplementation(() => null);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the loading overlay until the live frame loads', () => {
    render(<BrowserlessAuctionFrame {...baseProps} />);

    expect(screen.getByText('Opening Copart live view')).toBeInTheDocument();

    loadFrame();

    expect(screen.queryByText('Opening Copart live view')).not.toBeInTheDocument();
  });

  it('renders session and connection state badges', () => {
    render(
      <BrowserlessAuctionFrame
        {...baseProps}
        accountEmail="dealer@example.com"
        loginMode="fresh"
        cookieExpiresAt="2026-07-19T12:00:00.000Z"
        connectionPhase="reconnecting"
        latencyMs={42}
        queuedActionCount={2}
        isSessionStale
      />,
    );

    expect(screen.getByText('Fresh login')).toBeInTheDocument();
    expect(screen.getByText('Realtime reconnecting')).toBeInTheDocument();
    expect(screen.getByText('Realtime RTT 42ms')).toBeInTheDocument();
    expect(screen.getByText('2 queued')).toBeInTheDocument();
    expect(screen.getByText('Session refresh recommended')).toBeInTheDocument();
    expect(screen.getByText(/dealer@example\.com/)).toBeInTheDocument();
    expect(screen.getByText(/Cookies expire/)).toBeInTheDocument();
  });

  it('falls back to generic labels when session metadata is missing', () => {
    render(<BrowserlessAuctionFrame {...baseProps} connectionPhase="disconnected" />);

    expect(screen.getByText('Session active')).toBeInTheDocument();
    expect(screen.getByText('Realtime offline')).toBeInTheDocument();
    expect(screen.getByText(/Authenticated Copart session/)).toBeInTheDocument();
    expect(screen.getByText(/Session expiry unavailable/)).toBeInTheDocument();
  });

  it('opens DevTools with the websocket target encoded in the query', () => {
    render(<BrowserlessAuctionFrame {...baseProps} />);

    fireEvent.click(screen.getByRole('button', { name: /open devtools/i }));

    expect(window.open).toHaveBeenCalledWith(
      `${baseProps.viewerDevtoolsPath}?ws=${encodeURIComponent(
        `${window.location.host}${baseProps.viewerWebSocketPath}`,
      )}`,
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('invokes the reconnect and refresh callbacks', () => {
    const onReconnect = jest.fn();
    const onRefreshSession = jest.fn();
    render(
      <BrowserlessAuctionFrame
        {...baseProps}
        onReconnect={onReconnect}
        onRefreshSession={onRefreshSession}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /reconnect realtime/i }));
    fireEvent.click(screen.getByRole('button', { name: /refresh session/i }));

    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(onRefreshSession).toHaveBeenCalledTimes(1);
  });

  it('tracks frame age from the status event stream', () => {
    render(<BrowserlessAuctionFrame {...baseProps} />);
    const source = MockEventSource.instances[0];

    act(() => {
      source.onmessage?.({
        data: JSON.stringify({ latestFrameAtMs: Date.now() - 1200 }),
      } as MessageEvent);
    });

    expect(screen.getByText(/Frame age \d+ms/)).toBeInTheDocument();

    act(() => {
      source.onerror?.();
    });

    expect(screen.queryByText(/Frame age \d+ms/)).not.toBeInTheDocument();
  });

  it('maps clicks on the rendered frame to natural image coordinates', async () => {
    render(<BrowserlessAuctionFrame {...baseProps} />);
    const image = loadFrame();
    Object.defineProperty(image, 'clientWidth', { value: 640, configurable: true });
    Object.defineProperty(image, 'clientHeight', { value: 360, configurable: true });
    image.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 640,
        height: 360,
        right: 640,
        bottom: 360,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    fireEvent.click(image.parentElement as HTMLElement, { clientX: 320, clientY: 180 });

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        baseProps.viewerInteractionPath,
        expect.objectContaining({
          method: 'POST',
          credentials: 'include',
          body: JSON.stringify({ type: 'click', x: 640, y: 360 }),
        }),
      ),
    );
  });

  it('sends one scroll interaction per wheel lock window', async () => {
    render(<BrowserlessAuctionFrame {...baseProps} />);
    const image = loadFrame();
    const surface = image.parentElement as HTMLElement;

    fireEvent.wheel(surface, { deltaY: 120 });
    fireEvent.wheel(surface, { deltaY: 240 });

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        baseProps.viewerInteractionPath,
        expect.objectContaining({
          body: JSON.stringify({ type: 'scroll', deltaY: 120 }),
        }),
      ),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ignores clicks before a frame has been measured', async () => {
    render(<BrowserlessAuctionFrame {...baseProps} />);
    const image = screen.getByAltText('Live Copart view');

    fireEvent.click(image.parentElement as HTMLElement, { clientX: 10, clientY: 10 });

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
