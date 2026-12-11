import { io, Socket } from 'socket.io-client';
import { getSocketBaseUrl } from '@/lib/socket-url';
import {
  CLIENT_OUTDATED_ERROR_PREFIX,
  GAME_PROTOCOL_AUTH_KEY,
  GAME_PROTOCOL_VERSION,
} from '@contracts/socket';

let socket: Socket | null = null;
let latestAuthToken: string | undefined;
let authTokenProvider: (() => Promise<string | null>) | undefined;

type WindowWithGameSocket = Window & {
  __MEITRA_GAME_SOCKET__?: Socket;
};

function getWindowSocket(): Socket | null {
  if (typeof window === 'undefined') return null;

  return (window as WindowWithGameSocket).__MEITRA_GAME_SOCKET__ ?? null;
}

function setWindowSocket(nextSocket: Socket | null): void {
  if (typeof window === 'undefined') return;

  const gameWindow = window as WindowWithGameSocket;
  if (nextSocket) {
    gameWindow.__MEITRA_GAME_SOCKET__ = nextSocket;
    return;
  }

  delete gameWindow.__MEITRA_GAME_SOCKET__;
}

export function setSocketAuthTokenProvider(
  provider: (() => Promise<string | null>) | undefined,
): void {
  authTokenProvider = provider;
}

type SocketAuth = {
  roomId: string;
  token?: string;
  [GAME_PROTOCOL_AUTH_KEY]: typeof GAME_PROTOCOL_VERSION;
};

// Read on every connect and reconnect, so a server restart puts the socket
// back in the room stored when the player joined it.
async function buildSocketAuth(cb: (data: SocketAuth) => void): Promise<void> {
  const currentRoomId = sessionStorage.getItem('roomId') || '';
  if (authTokenProvider) {
    latestAuthToken = await authTokenProvider() ?? latestAuthToken;
  }
  cb({
    roomId: currentRoomId,
    token: latestAuthToken,
    [GAME_PROTOCOL_AUTH_KEY]: GAME_PROTOCOL_VERSION,
  });
}

const OUTDATED_RELOAD_KEY = 'meitra:outdated-client-reload-at';
const OUTDATED_RELOAD_INTERVAL_MS = 60_000;

// サーバーが新しい通信方式に切り替わったあとも古い JS のまま開いているタブは、
// 読み込み直して新しい JS を取りに行く。Web の配信が遅れていても繰り返さないよう、
// 1分に1回までにする。
function reloadIfClientOutdated(message: string): void {
  if (!message.startsWith(CLIENT_OUTDATED_ERROR_PREFIX)) return;
  const lastReloadAt = Number(sessionStorage.getItem(OUTDATED_RELOAD_KEY) ?? 0);
  if (Date.now() - lastReloadAt < OUTDATED_RELOAD_INTERVAL_MS) return;
  sessionStorage.setItem(OUTDATED_RELOAD_KEY, String(Date.now()));
  window.location.reload();
}

function detectSafari(): boolean {
  if (typeof window === 'undefined') return false;

  const userAgent = window.navigator.userAgent.toLowerCase();
  const isSafari = userAgent.includes('safari') && !userAgent.includes('chrome');
  const isIOS = /ipad|iphone|ipod/.test(userAgent);

  return isSafari || isIOS;
}

export function getSocket(authToken?: string): Socket {
  latestAuthToken = authToken ?? latestAuthToken;
  socket = getWindowSocket() ?? socket;

  if (!socket && typeof window !== 'undefined') {
    const socketUrl = getSocketBaseUrl();

    const isSafari = detectSafari();

    const socketOptions = {
      transports: isSafari ? ['polling', 'websocket'] : ['websocket', 'polling'],
      auth: buildSocketAuth,
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 30000,
      ...(isSafari && {
        upgrade: true,
        rememberUpgrade: true,
      }),
    };

    socket = io(socketUrl, socketOptions);
    setWindowSocket(socket);

    console.log('[Socket] Creating new connection to:', socketUrl);
    console.log('[Socket] Browser:', isSafari ? 'Safari/iOS' : 'Other');
    console.log('[Socket] Transports:', socketOptions.transports);
    console.log('[Socket] Auth token:', authToken ? 'present' : 'none');
    console.log('[Socket] Auth roomId will be read dynamically from sessionStorage on each connect');

    socket.on('connect', () => {
      console.log('[Socket] Connected successfully with transport:', socket?.io?.engine?.transport?.name ?? 'unknown', {
        socketId: socket?.id ?? null,
        storedRoomId: sessionStorage.getItem('roomId') || null,
      });
    });

    socket.on('connect_error', (error) => {
      // Expected during backend cold start / local backend restarts.
      console.warn('[Socket] Connection error:', error.message);
      reloadIfClientOutdated(error.message);
    });

    socket.on('disconnect', (reason) => {
      console.warn('[Socket] Disconnected:', {
        reason,
        socketId: socket?.id ?? null,
        storedRoomId: sessionStorage.getItem('roomId') || null,
      });
    });
  }
  return socket!;
}

export function getExistingSocket(): Socket | null {
  socket = getWindowSocket() ?? socket;
  return socket;
}

export function reconnectSocket(authToken?: string): Socket {
  latestAuthToken = authToken ?? latestAuthToken;
  const existingSocket = getExistingSocket();

  if (existingSocket) {
    existingSocket.auth = buildSocketAuth;
    existingSocket.disconnect();
    existingSocket.connect();
    return existingSocket;
  }

  const nextSocket = getSocket(authToken);
  nextSocket.connect();
  return nextSocket;
}

export function disconnectSocket(): void {
  const existingSocket = getExistingSocket();
  existingSocket?.disconnect();
  socket = null;
  setWindowSocket(null);
  latestAuthToken = undefined;
}
