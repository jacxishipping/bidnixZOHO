import { useEffect, useState, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { SOCKET_BASE_URL_CANDIDATES, getToken } from './api';

let socketInstance: Socket | null = null;

/**
 * Establishes and returns a singleton socket.io connection.
 * This function will only create a new socket if one doesn't already exist
 * or if the existing one is disconnected.
 */
const getSocket = async (): Promise<Socket> => {
  if (socketInstance && socketInstance.connected) {
    return socketInstance;
  }

  // This logic is simplified. A more robust version could try multiple candidates.
  const socketUrl = SOCKET_BASE_URL_CANDIDATES[0];
  if (!socketUrl) {
    throw new Error('No socket URL is configured.');
  }

  const token = await getToken();

  return new Promise((resolve, reject) => {
    const newSocket = io(socketUrl, {
      auth: { token },
      transports: ['websocket'], // Force websocket connection
    });

    newSocket.on('connect', () => {
      console.log('Socket connected:', newSocket.id);
      socketInstance = newSocket;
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
export const useSocketEvent = <T>(eventName: string, callback: (data: T) => void) => {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    let socket: Socket;

    const connectAndSubscribe = async () => {
      try {
        socket = await getSocket();

        const handler = (data: T) => {
          callbackRef.current(data);
        };

        socket.on(eventName, handler);

        return () => {
          socket.off(eventName, handler);
        };
      } catch (error) {
        console.error('Failed to connect to socket for event:', eventName);
      }
    };

    connectAndSubscribe();
  }, [eventName]);
};
