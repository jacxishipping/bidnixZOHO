/**
 * @jest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { useSocketEvent } from './socket';

type Listener = (...args: unknown[]) => void;

interface FakeSocket {
  id: string;
  connected: boolean;
  listeners: Map<string, Set<Listener>>;
  on: (event: string, handler: Listener) => FakeSocket;
  off: (event: string, handler: Listener) => FakeSocket;
  emit: jest.Mock;
}

const createdSockets: FakeSocket[] = [];
let socketBehavior: 'connect' | 'error' = 'connect';
let socketCounter = 0;

const createFakeSocket = (): FakeSocket => {
  socketCounter += 1;

  const socket: FakeSocket = {
    id: `socket-${socketCounter}`,
    connected: false,
    listeners: new Map(),
    on: (event, handler) => {
      if (!socket.listeners.has(event)) socket.listeners.set(event, new Set());
      socket.listeners.get(event)!.add(handler);

      // Settle the connection synchronously so the pending promise resolves or
      // rejects inside the current test, never a later one. Errors are emitted
      // when the error handler is registered, since that happens after 'connect'.
      if (event === 'connect' && socketBehavior === 'connect') {
        socket.connected = true;
        handler();
      }
      if (event === 'connect_error' && socketBehavior === 'error') {
        handler(new Error('boom'));
      }

      return socket;
    },
    off: (event, handler) => {
      socket.listeners.get(event)?.delete(handler);
      return socket;
    },
    emit: jest.fn(),
  };

  createdSockets.push(socket);
  return socket;
};

const mockIo = jest.fn(() => createFakeSocket());
const mockGetToken = jest.fn();

// The factories are hoisted above these declarations, so they read the mocks
// lazily from globalThis instead of closing over the consts.
(globalThis as unknown as { __mockIo: jest.Mock }).__mockIo = mockIo;
(globalThis as unknown as { __mockGetToken: jest.Mock }).__mockGetToken = mockGetToken;

jest.mock(
  'socket.io-client',
  () => ({
    io: (...args: unknown[]) =>
      (globalThis as unknown as { __mockIo: jest.Mock }).__mockIo(...args),
    Socket: class {},
  }),
  { virtual: true },
);
jest.mock(
  './api',
  () => ({
    getToken: (...args: unknown[]) =>
      (globalThis as unknown as { __mockGetToken: jest.Mock }).__mockGetToken(...args),
    SOCKET_BASE_URL_CANDIDATES: ['https://bidnix.io'],
  }),
  { virtual: true },
);

/**
 * The hook is imported statically: reloading it inside jest.isolateModules would
 * give it a different React instance than the one @testing-library renders with.
 */
const flush = () =>
  act(async () => {
    // Let the connect chain settle: getToken -> io() -> connect callback.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

beforeEach(() => {
  jest.clearAllMocks();
  createdSockets.length = 0;
  socketBehavior = 'connect';
  socketCounter = 0;
  mockGetToken.mockResolvedValue('token-1');
});

describe('useSocketEvent', () => {
  // Each test uses its own namespace: socket.ts keeps a module-level singleton
  // per namespace, so reusing one namespace would leak a connected socket.
  const lastSocket = () => createdSockets[createdSockets.length - 1];

  it('connects with the token and subscribes to the event', async () => {
    const callback = jest.fn();

    const { unmount } = renderHook(() =>
      useSocketEvent('bid:update', callback, { namespace: '/basic' }),
    );
    await flush();

    expect(mockIo).toHaveBeenCalledWith('https://bidnix.io/basic', {
      auth: { token: 'token-1' },
      transports: ['websocket'],
    });
    expect(lastSocket().listeners.get('bid:update')?.size).toBe(1);

    unmount();
    expect(lastSocket().listeners.get('bid:update')?.size).toBe(0);
  });

  it('calls the latest callback with the event payload', async () => {
    const first = jest.fn();
    const second = jest.fn();

    const { rerender } = renderHook(
      ({ cb }) => useSocketEvent('bid:update', cb, { namespace: '/cb' }),
      { initialProps: { cb: first } },
    );
    await flush();

    rerender({ cb: second });
    act(() => {
      lastSocket()
        .listeners.get('bid:update')
        ?.forEach((handler) => handler({ lot: 1 }));
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({ lot: 1 });
  });

  it('joins the room when a payload is provided', async () => {
    renderHook(() =>
      useSocketEvent('bid:update', jest.fn(), {
        namespace: '/join',
        joinRoom: { eventName: 'join:auction', payload: 'auction-1' },
      }),
    );
    await flush();

    expect(lastSocket().emit).toHaveBeenCalledWith('join:auction', 'auction-1');
  });

  it('does not join the room without a payload', async () => {
    renderHook(() =>
      useSocketEvent('bid:update', jest.fn(), {
        namespace: '/no-join',
        joinRoom: { eventName: 'join:auction', payload: null },
      }),
    );
    await flush();

    expect(lastSocket().emit).not.toHaveBeenCalled();
  });

  it('reuses a connected socket for the same namespace', async () => {
    const first = renderHook(() => useSocketEvent('a', jest.fn(), { namespace: '/live' }));
    await flush();
    const second = renderHook(() => useSocketEvent('b', jest.fn(), { namespace: '/live' }));
    await flush();

    expect(mockIo).toHaveBeenCalledTimes(1);
    expect(mockIo).toHaveBeenCalledWith('https://bidnix.io/live', expect.any(Object));

    first.unmount();
    second.unmount();
  });

  it('logs and stops subscribing when the connection fails', async () => {
    socketBehavior = 'error';
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    renderHook(() => useSocketEvent('bid:update', jest.fn(), { namespace: '/failing' }));
    await flush();

    expect(consoleError).toHaveBeenCalledWith(
      'Failed to connect to socket for event:',
      'bid:update',
    );
    expect(lastSocket().listeners.get('bid:update')).toBeUndefined();

    consoleError.mockRestore();
  });
});
