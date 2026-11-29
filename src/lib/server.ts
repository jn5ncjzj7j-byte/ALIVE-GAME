import { Capacitor } from '@capacitor/core';

const configuredServerUrl = import.meta.env.VITE_SERVER_URL?.trim().replace(/\/+$/, '') ?? '';
const defaultNativeServerUrl = 'https://alive-game-server.onrender.com';

function getServerBaseUrl(): string {
  if (configuredServerUrl) return configuredServerUrl;
  if (typeof window !== 'undefined') {
    const isNative = Capacitor.isNativePlatform() || window.location.protocol === 'tauri:' || window.location.hostname === 'tauri.localhost';
    if (!isNative && /^https?:$/.test(window.location.protocol)) return window.location.origin;
  }
  return defaultNativeServerUrl;
}

export function serverApiUrl(path: string): string {
  return new URL(path.replace(/^\/+/, ''), `${getServerBaseUrl()}/`).toString();
}

export function serverWebSocketUrl(path: string): string {
  const url = new URL(path.replace(/^\/+/, ''), `${getServerBaseUrl()}/`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}
