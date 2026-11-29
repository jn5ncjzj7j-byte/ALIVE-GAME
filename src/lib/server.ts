const configuredServerUrl = import.meta.env.VITE_SERVER_URL?.trim().replace(/\/+$/, '') || 'https://alive-game-server.onrender.com';

function getServerBaseUrl(): string {
  if (configuredServerUrl) return configuredServerUrl;
  if (typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)) return window.location.origin;
  throw new Error('The online game server is not configured. Set VITE_SERVER_URL to your ALIVE-GAME server address and rebuild the app.');
}

export function serverApiUrl(path: string): string {
  return new URL(path.replace(/^\/+/, ''), `${getServerBaseUrl()}/`).toString();
}

export function serverWebSocketUrl(path: string): string {
  const url = new URL(path.replace(/^\/+/, ''), `${getServerBaseUrl()}/`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}
