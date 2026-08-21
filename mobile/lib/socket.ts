import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { SOCKET_BASE_URL_CANDIDATES, getToken } from './api';

const socketInstances = new Map<string, Socket>();

/**
 * Establishes and returns a singleton socket.io connection.
 * This function will only create a new socket if one doesn't already exist
 * or if the existing one is disconnected.
 */
const getSocket = async (namespace = ''): Promise<Socket> => {
  const existingSocket = socketInstances.get(namespace);

  if (existingSocket?.connected) {
    return existingSocket;
  }

  // This logic is simplified. A more robust version could try multiple candidates.
  const socketUrl = SOCKET_BASE_URL_CANDIDATES[0];
  if (!socketUrl) {
    throw new Error('No socket URL is configured.');
  }

  const token = await getToken();

  return new Promise((resolve, reject) => {
    const newSocket = io(`${socketUrl}${namespace}`, {
      auth: { token },
      transports: ['websocket'], // Force websocket connection
    });

    newSocket.on('connect', () => {
      console.log('Socket connected:', newSocket.id);
      socketInstances.set(namespace, newSocket);
      resolve(newSocket);
    });

    newSocket.on('connect_error', (err) => {
      console.error('Socket connection error:', err.message);
      reject(err);
    });
  });
};

/**
 * A React hook to subscribe to a specific socket event.
 *
 * @param eventName The name of the event to listen for.
 * @param callback The function to call when the event is received.
 */
export const useSocketEvent = <T>(
  eventName: string,
  callback: (data: T) => void,
  options: {
    namespace?: string;
    joinRoom?: { eventName: string; payload: string | null | undefined };
  } = {},
) => {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    let socket: Socket | null = null;
    let active = true;
    let handler: ((data: T) => void) | null = null;

    const connectAndSubscribe = async () => {
      try {
        const nextSocket = await getSocket(options.namespace);

        if (!active) {
          return;
        }

        socket = nextSocket;

        if (options.joinRoom?.payload) {
          nextSocket.emit(options.joinRoom.eventName, options.joinRoom.payload);
        }

        handler = (data: T) => {
          callbackRef.current(data);
        };

        nextSocket.on(eventName, handler);
      } catch {
        if (active) {
          console.error('Failed to connect to socket for event:', eventName);
        }
      }
    };

    void connectAndSubscribe();

    return () => {
      active = false;

      if (socket && handler) {
        socket.off(eventName, handler);
      }
    };
  }, [eventName, options.joinRoom?.eventName, options.joinRoom?.payload, options.namespace]);
};
