'use client';

import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '@/store/auth-store';

const getBackendUrl = () => {
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();

  if (configuredApiUrl) {
    if (configuredApiUrl.startsWith('/')) {
      if (typeof window !== 'undefined') {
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
      transports: ['websocket', 'polling'],
      autoConnect: false,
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
) {
  const callbackRef = useRef(onMessage);
  callbackRef.current = onMessage;

  useEffect(() => {
    if (!room.id) return;

    const socket = getSocket();
    refCount++;

    if (!socket.connected) {
      socket.connect();
    }

    const joinEvent = room.type === 'dealer' ? 'joinDealer' : 'joinVehicle';
    const leaveEvent = room.type === 'dealer' ? 'leaveDealer' : 'leaveVehicle';

    socket.emit(joinEvent, room.id);

    const handler = (payload: T) => callbackRef.current(payload);
    socket.on(event, handler);

    return () => {
      socket.off(event, handler);
      socket.emit(leaveEvent, room.id);
      refCount--;

      if (refCount <= 0) {
        refCount = 0;
        socket.disconnect();
      }
    };
  }, [room.type, room.id, event]);
}
