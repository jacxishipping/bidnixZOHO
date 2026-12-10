/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { useLiveBidding } from './useLiveBidding';

type Handler = (...args: unknown[]) => void;

const socketListeners = new Map<string, Set<Handler>>();
const managerListeners = new Map<string, Set<Handler>>();

const emitTo = (listeners: Map<string, Set<Handler>>, event: string, ...args: unknown[]) => {
  listeners.get(event)?.forEach((handler) => handler(...args));
};

const fakeSocket = {
  connected: false,
  on: jest.fn(),
  off: jest.fn(),
  emit: jest.fn(),
  connect: jest.fn(),
  disconnect: jest.fn(),
  io: { on: jest.fn(), off: jest.fn() },
  timeout: jest.fn(),
};

const fakeIo = jest.fn((_url?: string, _options?: unknown) => fakeSocket);
(globalThis as unknown as { __fakeIo: typeof fakeIo }).__fakeIo = fakeIo;

jest.mock(
  'socket.io-client',
  () => ({
    io: (url: string, options: unknown) =>
      (globalThis as unknown as { __fakeIo: typeof fakeIo }).__fakeIo(url, options),
  }),
  { virtual: true },
);
jest.mock('@/lib/api', () => ({ SOCKET_BASE_URL_CANDIDATES: ['https://api.bidnix.io'] }), {
  virtual: true,
});

const setOnline = (online: boolean) => {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    get: () => online,
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  socketListeners.clear();
  managerListeners.clear();
  fakeSocket.connected = false;
  setOnline(true);

  fakeSocket.on.mockImplementation((event: string, handler: Handler) => {
    if (!socketListeners.has(event)) socketListeners.set(event, new Set());
    socketListeners.get(event)!.add(handler);
    return fakeSocket;
  });
  fakeSocket.off.mockImplementation((event: string, handler: Handler) => {
    socketListeners.get(event)?.delete(handler);
    return fakeSocket;
  });
  fakeSocket.connect.mockImplementation(() => {
    fakeSocket.connected = true;
    emitTo(socketListeners, 'connect');
  });
  fakeSocket.disconnect.mockImplementation(() => {
    fakeSocket.connected = false;
    emitTo(socketListeners, 'disconnect', 'io client disconnect');
  });
  fakeSocket.io.on.mockImplementation((event: string, handler: Handler) => {
    if (!managerListeners.has(event)) managerListeners.set(event, new Set());
    managerListeners.get(event)!.add(handler);
  });
  fakeSocket.io.off.mockImplementation((event: string, handler: Handler) => {
    managerListeners.get(event)?.delete(handler);
  });
  fakeSocket.timeout.mockImplementation(() => ({
    emit: jest.fn((_event: string, _payload: unknown, callback: (error: Error | null) => void) =>
      callback(null),
    ),
  }));
});

afterEach(() => {
  setOnline(true);
});

describe('useLiveBidding', () => {
  it('stays idle without a room id', () => {
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: null }, 'vehicle:update', jest.fn()),
    );

    expect(result.current.phase).toBe('idle');
    expect(result.current.isConnected).toBe(false);
    expect(fakeIo).not.toHaveBeenCalled();
  });

  it('connects to the live-bidding namespace and joins the vehicle room', () => {
    const onMessage = jest.fn();
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', onMessage),
    );

    expect(fakeIo).toHaveBeenCalledWith('https://api.bidnix.io/live-bidding', expect.any(Object));
    expect(result.current.phase).toBe('connected');
    expect(fakeSocket.emit).toHaveBeenCalledWith('joinVehicle', 'v1');

    act(() => {
      emitTo(socketListeners, 'vehicle:update', { bid: 100 });
    });

    expect(onMessage).toHaveBeenCalledWith({ bid: 100 });
    expect(result.current.lastMessageAt).toEqual(expect.any(String));
  });

  it('joins the dealer room and leaves on unmount', () => {
    const { unmount } = renderHook(() =>
      useLiveBidding({ type: 'dealer', id: 'acc-1' }, 'dealer:update', jest.fn()),
    );

    expect(fakeSocket.emit).toHaveBeenCalledWith('joinDealer', 'acc-1');

    unmount();

    expect(fakeSocket.emit).toHaveBeenCalledWith('leaveDealer', 'acc-1');
    expect(fakeSocket.disconnect).toHaveBeenCalled();
  });

  it('records heartbeat latency', () => {
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );

    expect(fakeSocket.timeout).toHaveBeenCalledWith(5000);
    expect(result.current.latencyMs).toEqual(expect.any(Number));
  });

  it('reports a reconnect attempt and connection error', () => {
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );

    act(() => {
      emitTo(managerListeners, 'reconnect_attempt');
    });
    expect(result.current.phase).toBe('reconnecting');

    act(() => {
      emitTo(socketListeners, 'connect_error', new Error('handshake failed'));
    });
    expect(result.current.lastError).toBe('handshake failed');
    expect(result.current.isStale).toBe(true);
  });

  it('restores the connection after a server disconnect', () => {
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );
    jest.clearAllMocks();

    act(() => {
      fakeSocket.connected = false;
      emitTo(socketListeners, 'disconnect', 'io server disconnect');
    });

    expect(fakeSocket.connect).toHaveBeenCalled();
    expect(result.current.phase).toBe('connected');
  });

  it('marks the session as reconnecting after a transport disconnect', () => {
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );

    act(() => {
      emitTo(socketListeners, 'disconnect', 'transport close');
    });

    expect(result.current.phase).toBe('reconnecting');
    expect(result.current.lastError).toMatch(/Realtime connection interrupted/);
  });

  it('reacts to browser offline and online events', () => {
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );

    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current.isOnline).toBe(false);
    expect(result.current.phase).toBe('disconnected');
    expect(result.current.isStale).toBe(true);

    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current.isOnline).toBe(true);
    expect(result.current.phase).toBe('connected');
  });

  it('runs an action immediately while connected', async () => {
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );
    const action = jest.fn().mockResolvedValue(undefined);

    let outcome: { status: string } | undefined;
    await act(async () => {
      outcome = await result.current.queueAction('place bid', action);
    });

    expect(action).toHaveBeenCalled();
    expect(outcome).toEqual({ status: 'executed' });
  });

  it('queues actions while offline and replays them after reconnecting', async () => {
    setOnline(false);
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );
    const action = jest.fn().mockResolvedValue(undefined);

    let outcome: { status: string } | undefined;
    await act(async () => {
      outcome = await result.current.queueAction('place bid', action);
    });

    expect(action).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: 'queued' });
    expect(result.current.queuedActionCount).toBe(1);
    expect(result.current.lastError).toMatch(/Network unavailable/);

    await act(async () => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    await act(async () => {
      await result.current.flushQueuedActions();
    });

    expect(action).toHaveBeenCalled();
    await waitFor(() => expect(result.current.queuedActionCount).toBe(0));
  });

  it('keeps a failed queued action and records its error', async () => {
    setOnline(false);
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );

    await act(async () => {
      await result.current.queueAction(
        'place bid',
        jest.fn().mockRejectedValue(new Error('rejected')),
      );
    });
    await act(async () => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    await act(async () => {
      await result.current.flushQueuedActions();
    });

    expect(result.current.lastError).toBe('rejected');
    expect(result.current.queuedActionCount).toBe(1);
  });

  it('reconnects on demand', () => {
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'vehicle', id: 'v1' }, 'vehicle:update', jest.fn()),
    );
    jest.clearAllMocks();

    act(() => {
      fakeSocket.connected = false;
      emitTo(socketListeners, 'disconnect', 'transport close');
    });
    act(() => result.current.reconnect());

    expect(fakeSocket.connect).toHaveBeenCalled();
  });
});
