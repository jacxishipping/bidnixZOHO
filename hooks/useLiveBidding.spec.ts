import { act, renderHook, waitFor } from '@testing-library/react';
import { useLiveBidding } from './useLiveBidding';

type Listener = (...args: unknown[]) => void;

let socketListeners: Record<string, Listener[]>;
let ioListeners: Record<string, Listener[]>;

const emitToSocket = (event: string, ...args: unknown[]) => {
  for (const listener of socketListeners[event] ?? []) {
    listener(...args);
  }
};

const emitToIo = (event: string, ...args: unknown[]) => {
  for (const listener of ioListeners[event] ?? []) {
    listener(...args);
  }
};

type MockSocket = {
  connected: boolean;
  on: jest.Mock;
  off: jest.Mock;
  emit: jest.Mock;
  connect: jest.Mock;
  disconnect: jest.Mock;
  timeout: jest.Mock;
  io: { on: jest.Mock; off: jest.Mock };
};

const mockSocket: MockSocket = {
  connected: false,
  on: jest.fn((event: string, listener: Listener) => {
    (socketListeners[event] ??= []).push(listener);
  }),
  off: jest.fn((event: string, listener: Listener) => {
    socketListeners[event] = (socketListeners[event] ?? []).filter((entry) => entry !== listener);
  }),
  emit: jest.fn(),
  connect: jest.fn(() => {
    mockSocket.connected = true;
    emitToSocket('connect');
  }),
  disconnect: jest.fn(() => {
    mockSocket.connected = false;
  }),
  timeout: jest.fn(() => ({ emit: jest.fn() })),
  io: {
    on: jest.fn((event: string, listener: Listener) => {
      (ioListeners[event] ??= []).push(listener);
    }),
    off: jest.fn((event: string, listener: Listener) => {
      ioListeners[event] = (ioListeners[event] ?? []).filter((entry) => entry !== listener);
    }),
  },
};

jest.mock('socket.io-client', () => ({
  io: jest.fn(() => mockSocket),
}));

const dealerRoom = { type: 'dealer' as const, id: 'dealer-1' };

describe('useLiveBidding', () => {
  beforeEach(() => {
    socketListeners = {};
    ioListeners = {};
    mockSocket.connected = false;
    jest.clearAllMocks();
    mockSocket.timeout.mockImplementation(() => ({ emit: jest.fn() }));
  });

  it('stays idle without a room', () => {
    const onMessage = jest.fn();
    const { result } = renderHook(() =>
      useLiveBidding({ type: 'dealer', id: null }, 'bidUpdate', onMessage),
    );

    expect(result.current.phase).toBe('idle');
    expect(result.current.isConnected).toBe(false);
    expect(mockSocket.connect).not.toHaveBeenCalled();
  });

  it('connects, joins the dealer room and delivers messages', () => {
    const onMessage = jest.fn();
    const { result } = renderHook(() => useLiveBidding(dealerRoom, 'bidUpdate', onMessage));

    expect(result.current.phase).toBe('connected');
    expect(mockSocket.emit).toHaveBeenCalledWith('joinDealer', 'dealer-1');

    act(() => {
      emitToSocket('bidUpdate', { lot: 1 });
    });

    expect(onMessage).toHaveBeenCalledWith({ lot: 1 });
    expect(result.current.lastMessageAt).toEqual(expect.any(String));
    expect(result.current.isStale).toBe(false);
  });

  it('joins vehicle rooms', () => {
    renderHook(() => useLiveBidding({ type: 'vehicle', id: 'vehicle-1' }, 'bidUpdate', jest.fn()));

    expect(mockSocket.emit).toHaveBeenCalledWith('joinVehicle', 'vehicle-1');
  });

  it('leaves the room and disconnects on unmount', () => {
    const { unmount } = renderHook(() => useLiveBidding(dealerRoom, 'bidUpdate', jest.fn()));

    unmount();

    expect(mockSocket.emit).toHaveBeenCalledWith('leaveDealer', 'dealer-1');
    expect(mockSocket.disconnect).toHaveBeenCalledTimes(1);
  });

  it('queues actions while disconnected and flushes them on connect', async () => {
    const action = jest.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useLiveBidding(dealerRoom, 'bidUpdate', jest.fn()));

    act(() => {
      emitToSocket('disconnect', 'transport close');
    });
    expect(result.current.phase).toBe('reconnecting');

    let queued: { status: string } | undefined;
    await act(async () => {
      queued = await result.current.queueAction('Place bid', action);
    });

    expect(queued).toEqual({ status: 'queued' });
    expect(action).not.toHaveBeenCalled();
    expect(result.current.queuedActionCount).toBe(1);

    act(() => {
      mockSocket.connected = true;
      emitToSocket('connect');
    });

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.queuedActionCount).toBe(0));
  });

  it('runs actions immediately while connected', async () => {
    const action = jest.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useLiveBidding(dealerRoom, 'bidUpdate', jest.fn()));

    let queued: { status: string } | undefined;
    await act(async () => {
      queued = await result.current.queueAction('Place bid', action);
    });

    expect(queued).toEqual({ status: 'executed' });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('keeps a failed action queued and records its error', async () => {
    const failing = jest.fn().mockRejectedValue(new Error('bid rejected'));
    const second = jest.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useLiveBidding(dealerRoom, 'bidUpdate', jest.fn()));

    act(() => {
      emitToSocket('disconnect', 'transport close');
    });
    await act(async () => {
      await result.current.queueAction('First', failing);
      await result.current.queueAction('Second', second);
    });

    act(() => {
      mockSocket.connected = true;
      emitToSocket('connect');
    });

    await waitFor(() => expect(result.current.lastError).toBe('bid rejected'));
    expect(second).not.toHaveBeenCalled();
    expect(result.current.queuedActionCount).toBe(2);
  });

  it('tracks browser connectivity and reconnects when back online', () => {
    const { result } = renderHook(() => useLiveBidding(dealerRoom, 'bidUpdate', jest.fn()));

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(result.current.isOnline).toBe(false);
    expect(result.current.phase).toBe('disconnected');
    expect(result.current.isStale).toBe(true);

    mockSocket.connected = false;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    expect(result.current.isOnline).toBe(true);
    expect(mockSocket.connect).toHaveBeenCalled();
  });

  it('marks the connection stale when a heartbeat times out', () => {
    jest.useFakeTimers();
    mockSocket.timeout.mockImplementation(() => ({
      emit: (_event: string, _payload: unknown, callback: (error: Error) => void) =>
        callback(new Error('timeout')),
    }));

    const { result } = renderHook(() => useLiveBidding(dealerRoom, 'bidUpdate', jest.fn()));

    expect(result.current.lastError).toBe(
      'Realtime heartbeat timed out. Connection may be unstable.',
    );
    expect(result.current.isStale).toBe(true);
    jest.useRealTimers();
  });
});
