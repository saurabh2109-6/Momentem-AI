import { io, Socket } from 'socket.io-client';
import { api } from './api';

let battleSocket: Socket | null = null;
let refreshingSocketToken = false;

export function getSocketBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SOCKET_URL ||
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/?$/, '') ||
    'http://localhost:3001'
  );
}

/**
 * Returns false on stateless Vercel serverless hosts unless an explicit
 * NEXT_PUBLIC_SOCKET_URL is configured, avoiding wasted failing WS handshakes.
 */
export function isRealtimeSocketSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (process.env.NEXT_PUBLIC_SOCKET_URL) return true;
  const base = getSocketBaseUrl();
  return !/\.vercel\.app(\/|$)/i.test(base);
}

export function getBattleSocket(): Socket | null {
  if (typeof window === 'undefined') return null;
  if (!isRealtimeSocketSupported()) return null;
  const token = localStorage.getItem('momentum_token');
  const refreshToken = localStorage.getItem('momentum_refresh_token');
  if (!token && !refreshToken) return null;

  if (battleSocket) {
    if (!battleSocket.connected) {
      battleSocket.connect();
    }
    return battleSocket;
  }

  battleSocket = io(`${getSocketBaseUrl()}/battles`, {
    auth: (cb) => {
      cb({ token: localStorage.getItem('momentum_token') || '' });
    },
    withCredentials: true,
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 800,
    reconnectionDelayMax: 6000,
  });

  battleSocket.on('connect_error', async (err) => {
    if (refreshingSocketToken) return;
    if (!localStorage.getItem('momentum_refresh_token')) return;
    const msg = String(err?.message || '').toLowerCase();
    const isAuthError =
      msg.includes('jwt') ||
      msg.includes('token') ||
      msg.includes('unauthorized') ||
      msg.includes('auth');
    if (!isAuthError) return;
    refreshingSocketToken = true;
    try {
      await api.get('/auth/me');
      battleSocket?.connect();
    } catch {
      // Redirect handled by api interceptor if refresh fails with 401/403
    } finally {
      refreshingSocketToken = false;
    }
  });

  return battleSocket;
}

export function disconnectBattleSocket() {
  if (battleSocket) {
    battleSocket.disconnect();
    battleSocket = null;
  }
}
