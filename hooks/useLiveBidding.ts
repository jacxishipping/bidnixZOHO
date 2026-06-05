'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '@/store/auth-store';

const HEARTBEAT_INTERVAL_MS = 15000;
const STALE_AFTER_MS = 45000;
const LOCAL_BACKEND_FALLBACK_PORT = '4000';

export type LiveBiddingPhase =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export type QueueActionStatus = 'executed' | 'queued';

type QueuedAction = {
  id: string;
  label: string;
  run: () => Promise<void>;
};

export type LiveBiddingState = {
  phase: LiveBiddingPhase;
  isConnected: boolean;
  isStale: boolean;
  isOnline: boolean;
  latencyMs: number | null;
  lastMessageAt: string | null;
  queuedActionCount: number;
  lastError: string | null;
  reconnect: () => void;
  flushQueuedActions: () => Promise<void>;
  queueAction: (
    label: string,
    action: () => Promise<void>,
  ) => Promise<{ status: QueueActionStatus }>;
};

const canReadBrowserOnlineState = () =>
  typeof window !== 'undefined' &&
  typeof window.navigator !== 'undefined' &&
  typeof window.navigator.onLine === 'boolean';

const canUseBrowserNetworkEvents = () =>
  typeof window !== 'undefined' &&
  typeof window.addEventListener === 'function' &&
  typeof window.removeEventListener === 'function';

const getIsOnline = () => (canReadBrowserOnlineState() ? window.navigator.onLine : true);

const getBackendUrl = () => {
  const configuredLiveBiddingUrl = process.env.NEXT_PUBLIC_LIVE_BIDDING_URL?.trim();
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();

  if (configuredLiveBiddingUrl) {
    return configuredLiveBiddingUrl
      .replace(/\/live-bidding\/?$/, '')
      .replace(/\/api(?:\/v1)?\/?$/, '');
  }

  if (configuredApiUrl) {
    if (configuredApiUrl.startsWith('/')) {
      if (typeof window !== 'undefined') {
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
          return `${window.location.protocol}//${window.location.hostname}:${LOCAL_BACKEND_FALLBACK_PORT}`;
        }

        return window.location.origin;
      }

      return '';
    }

    return configuredApiUrl.replace(/\/api(?:\/v1)?\/?$/, '');
  }

  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:4000`;
  }

  return 'http://localhost:4000';
};

let sharedSocket: Socket | null = null;
let refCount = 0;

function getSocket(): Socket {
  if (!sharedSocket) {
    sharedSocket = io(`${getBackendUrl()}/live-bidding`, {
      transports: ['websocket'],
      upgrade: false,
      rememberUpgrade: true,
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  }
  return sharedSocket;
}

/**
 * Subscribe to a Socket.IO event on the /live-bidding namespace.
 * Automatically joins/leaves a room and manages the shared connection lifecycle.
 */
export function useLiveBidding<T = unknown>(
  room: { type: 'dealer' | 'vehicle'; id: string | null | undefined },
  event: string,
  onMessage: (payload: T) => void,
): LiveBiddingState {
  const callbackRef = useRef(onMessage);
  const queueRef = useRef<QueuedAction[]>([]);
  const flushInFlightRef = useRef(false);
  const phaseRef = useRef<LiveBiddingPhase>(room.id ? 'connecting' : 'idle');
  const lastActivityRef = useRef<number | null>(null);
  callbackRef.current = onMessage;

  const [phase, setPhase] = useState<LiveBiddingPhase>(room.id ? 'connecting' : 'idle');
  const [isOnline, setIsOnline] = useState(() => getIsOnline());
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastMessageAt, setLastMessageAt] = useState<string | null>(null);
  const [queuedActionCount, setQueuedActionCount] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState(false);

  const updatePhase = useCallback((nextPhase: LiveBiddingPhase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  }, []);

  const markActivity = useCallback(() => {
    const timestamp = Date.now();
    lastActivityRef.current = timestamp;
    setLastMessageAt(new Date(timestamp).toISOString());
    setIsStale(false);
    setLastError(null);
  }, []);

  const flushQueuedActions = useCallback(async () => {
    if (flushInFlightRef.current || queueRef.current.length === 0) {
      return;
    }

    if (!getIsOnline() || phaseRef.current !== 'connected') {
      return;
    }

    flushInFlightRef.current = true;

    try {
      while (queueRef.current.length > 0) {
        const nextAction = queueRef.current[0];

        try {
          await nextAction.run();
          queueRef.current.shift();
          setQueuedActionCount(queueRef.current.length);
        } catch (error) {
          setLastError(
            error instanceof Error
              ? error.message
              : `Unable to replay queued action: ${nextAction.label}`,
          );
          break;
        }
      }
    } finally {
      flushInFlightRef.current = false;
    }
  }, []);

  const queueAction = useCallback(async (label: string, action: () => Promise<void>) => {
    const canRunNow = getIsOnline() && phaseRef.current === 'connected';

    if (canRunNow) {
      await action();
      return { status: 'executed' as const };
    }

    queueRef.current.push({
      id: `${Date.now()}-${queueRef.current.length + 1}`,
      label,
      run: action,
    });
    setQueuedActionCount(queueRef.current.length);
    setLastError(
      !getIsOnline()
        ? 'Network unavailable. Action queued until connectivity returns.'
        : 'Realtime connection recovering. Action queued temporarily.',
    );

    return { status: 'queued' as const };
  }, []);

  const reconnect = useCallback(() => {
    if (!room.id) {
      updatePhase('idle');
      return;
    }

    const socket = getSocket();
    setLastError(null);
    updatePhase(socket.connected ? 'connected' : isOnline ? 'reconnecting' : 'disconnected');

    if (!socket.connected) {
      socket.connect();
    }
  }, [isOnline, room.id, updatePhase]);

  useEffect(() => {
    if (!canUseBrowserNetworkEvents()) {
      return;
    }

    const handleOnline = () => {
      setIsOnline(true);
      if (room.id) {
        reconnect();
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      updatePhase('disconnected');
      setIsStale(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [reconnect, room.id, updatePhase]);

  useEffect(() => {
    if (!room.id) {
      updatePhase('idle');
      return;
    }

    const socket = getSocket();
    refCount++;

    const joinEvent = room.type === 'dealer' ? 'joinDealer' : 'joinVehicle';
    const leaveEvent = room.type === 'dealer' ? 'leaveDealer' : 'leaveVehicle';

    const joinRoom = () => {
      socket.emit(joinEvent, room.id);
    };

    const handleConnect = () => {
      updatePhase('connected');
      markActivity();
      joinRoom();
      void flushQueuedActions();
    };

    const handleDisconnect = (reason: string) => {
      updatePhase(isOnline ? 'reconnecting' : 'disconnected');
      setIsStale(true);
      setLastError(
        reason === 'io server disconnect'
          ? 'Realtime session ended. Attempting to restore the live lane.'
          : 'Realtime connection interrupted. Reconnecting...',
      );

      if (reason === 'io server disconnect' && isOnline) {
        socket.connect();
      }
    };

    const handleConnectError = (error: Error) => {
      updatePhase(isOnline ? 'reconnecting' : 'error');
      setLastError(error.message || 'Unable to connect to live bidding.');
      setIsStale(true);
    };

    const handleReconnectAttempt = () => {
      updatePhase('reconnecting');
    };

    const handler = (payload: T) => {
      markActivity();
      callbackRef.current(payload);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.io.on('reconnect_attempt', handleReconnectAttempt);
    socket.on(event, handler);

    if (!socket.connected) {
      updatePhase(isOnline ? 'connecting' : 'disconnected');
      if (isOnline) {
        socket.connect();
      }
    } else {
      handleConnect();
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.io.off('reconnect_attempt', handleReconnectAttempt);
      socket.off(event, handler);
      socket.emit(leaveEvent, room.id);
      refCount--;

      if (refCount <= 0) {
        refCount = 0;
        socket.disconnect();
      }
    };
  }, [event, flushQueuedActions, isOnline, markActivity, room.id, room.type, updatePhase]);

  useEffect(() => {
    if (!room.id) {
      return;
    }

    const socket = getSocket();

    const sendHeartbeat = () => {
      if (!socket.connected) {
        return;
      }

      const clientSentAt = Date.now();

      socket.timeout(5000).emit('heartbeat', { clientSentAt }, (error: Error | null) => {
        if (error) {
          setLastError('Realtime heartbeat timed out. Connection may be unstable.');
          setIsStale(true);
          return;
        }

        setLatencyMs(Date.now() - clientSentAt);
        markActivity();
      });
    };

    sendHeartbeat();

    const intervalId = setInterval(() => {
      sendHeartbeat();

      if (lastActivityRef.current && Date.now() - lastActivityRef.current > STALE_AFTER_MS) {
        setIsStale(true);
      }
    }, HEARTBEAT_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [markActivity, room.id]);

  return useMemo(
    () => ({
      phase,
      isConnected: phase === 'connected',
      isStale,
      isOnline,
      latencyMs,
      lastMessageAt,
      queuedActionCount,
      lastError,
      reconnect,
      flushQueuedActions,
      queueAction,
    }),
    [
      flushQueuedActions,
      isOnline,
      isStale,
      lastError,
      lastMessageAt,
      latencyMs,
      phase,
      queueAction,
      queuedActionCount,
      reconnect,
    ],
  );
}
