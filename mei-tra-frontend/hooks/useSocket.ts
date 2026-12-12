import { useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import {
  getExistingSocket,
  getSocket,
  setSocketAuthTokenProvider,
} from '../app/socket';
import { useAuth } from './useAuth';

export interface UseSocketReturn {
  socket: Socket | null;
  isConnected: boolean;
  isConnecting: boolean;
}

let sharedConnectInFlight = false;

export function useSocket(): UseSocketReturn {
  const { getAccessToken, loading, user } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const isInitializingRef = useRef<boolean>(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);

  useEffect(() => {
    let isMounted = true;
    let managedSocket: Socket | null = null;

    // On sign-out AuthContext disconnects and drops the shared socket, so stop handing it out.
    if (!loading && !user) {
      socketRef.current = null;
      authTokenRef.current = null;
      // A socket closed before it connected sends no disconnect event, so this flag is never cleared otherwise.
      sharedConnectInFlight = false;
      setSocket(null);
      setIsConnected(false);
      setIsConnecting(false);
      return;
    }

    // Wait for auth to complete before initializing socket
    if (isInitializingRef.current || loading) {
      return;
    }

    const initializeSocket = async () => {
      isInitializingRef.current = true;
      setSocketAuthTokenProvider(getAccessToken);

      const existingSocket = getExistingSocket();
      if (existingSocket) {
        socketRef.current = existingSocket;
        if (isMounted) {
          setSocket(existingSocket);
        }
      }

      // If a socket already exists and is connected, reflect that immediately
      if (socketRef.current?.connected) {
        if (isMounted) {
          setIsConnected(true);
          setIsConnecting(false);
        }
        isInitializingRef.current = false;
        return;
      }

      if (isMounted) {
        setIsConnecting(true);
      }

      try {
        // Get auth token first - authentication is required
        console.log('[useSocket] Getting auth token before connection...');
        const token = authTokenRef.current ?? await getAccessToken();

        // The user signed out or this effect re-ran while waiting: a newer run owns the socket now.
        if (!isMounted) {
          return;
        }

        if (!token) {
          console.warn('[useSocket] No auth token available - cannot connect');
          if (isMounted) {
            setIsConnected(false);
            setIsConnecting(false);
          }
          isInitializingRef.current = false;
          return;
        }

        console.log('[useSocket] Auth token retrieved, initializing socket with token');
        authTokenRef.current = token;

        // Initialize or reuse the shared game socket. Multiple hooks can call
        // useSocket on the same page, but only one socket connection should be
        // created and connected.
        socketRef.current = getExistingSocket() ?? getSocket(token);
        managedSocket = socketRef.current;
        if (isMounted) {
          setSocket(managedSocket);
        }

        // Set up connection listeners
        if (managedSocket) {
          const handleConnect = () => {
            console.log('[useSocket] Socket connected successfully');
            if (!isMounted) return;
            setIsConnected(true);
            setIsConnecting(false);
            sharedConnectInFlight = false;
            isInitializingRef.current = false;
          };

          const handleDisconnect = (reason: string) => {
            console.warn('[useSocket] Socket disconnected', {
              reason,
              socketId: managedSocket?.id ?? null,
              storedRoomId:
                typeof window !== 'undefined'
                  ? sessionStorage.getItem('roomId')
                  : null,
            });
            if (!isMounted) return;
            setIsConnected(false);
            setIsConnecting(true);
            sharedConnectInFlight = false;
            isInitializingRef.current = false;
          };

          const handleConnectError = (error: Error) => {
            console.warn('[useSocket] Connection error:', error);
            if (!isMounted) return;
            setIsConnected(false);
            // Backend cold start中も再接続を継続する
            setIsConnecting(true);
            sharedConnectInFlight = false;
            isInitializingRef.current = false;
          };

          const handleReconnectAttempt = (attempt: number) => {
            console.log('[useSocket] Reconnect attempt', {
              attempt,
              storedRoomId:
                typeof window !== 'undefined'
                  ? sessionStorage.getItem('roomId')
                  : null,
            });
            if (!isMounted) return;
            setIsConnecting(true);
          };

          const handleReconnectFailed = () => {
            console.warn('[useSocket] Reconnect failed', {
              storedRoomId:
                typeof window !== 'undefined'
                  ? sessionStorage.getItem('roomId')
                  : null,
            });
            if (!isMounted) return;
            setIsConnected(false);
            setIsConnecting(false);
          };

          managedSocket.on('connect', handleConnect);
          managedSocket.on('disconnect', handleDisconnect);
          managedSocket.on('connect_error', handleConnectError);
          managedSocket.io.on('reconnect_attempt', handleReconnectAttempt);
          managedSocket.io.on('reconnect_failed', handleReconnectFailed);

          // Connect the socket if not already connected
          if (
            !managedSocket.connected
            && !managedSocket.active
            && !sharedConnectInFlight
          ) {
            console.log('[useSocket] Attempting to connect socket with auth token...');
            sharedConnectInFlight = true;
            managedSocket.connect();
          } else if (!managedSocket.connected) {
            console.log('[useSocket] Socket connection already in progress');
            if (isMounted) {
              setIsConnecting(true);
            }
            isInitializingRef.current = false;
          } else {
            // Already connected, update state immediately
            console.log('[useSocket] Socket already connected');
            if (isMounted) {
              setIsConnected(true);
              setIsConnecting(false);
            }
            isInitializingRef.current = false;
          }

          return () => {
            managedSocket?.off('connect', handleConnect);
            managedSocket?.off('disconnect', handleDisconnect);
            managedSocket?.off('connect_error', handleConnectError);
            managedSocket?.io.off('reconnect_attempt', handleReconnectAttempt);
            managedSocket?.io.off('reconnect_failed', handleReconnectFailed);
          };
        }
      } catch (error) {
        console.error('[useSocket] Error in initializeSocket:', error);
        if (isMounted) {
          setIsConnected(false);
          setIsConnecting(false);
        }
        isInitializingRef.current = false;
      }
    };

    let cleanupHandlers: (() => void) | undefined;
    initializeSocket().then((cleanup) => {
      cleanupHandlers = cleanup;
    });

    return () => {
      isMounted = false;
      // Reset so the next effect invocation (e.g. React Strict Mode re-mount) can re-initialize.
      // Without this, if Strict Mode cleanup runs before initializeSocket() resolves, the
      // isInitializingRef stays true and blocks all future runs.
      isInitializingRef.current = false;
      cleanupHandlers?.();
    };
  }, [loading, user, getAccessToken]); // Wait for auth loading to complete

  // Note: Auth token is now provided at connection time, so no need for separate update-auth effect
  // The token is already included in the initial socket connection

  useEffect(() => {
    return () => {
      // Don't disconnect on unmount as other components might be using it
      // The socket will be cleaned up when the page is refreshed or closed
    };
  }, []);

  return {
    socket,
    isConnected,
    isConnecting
  };
}
