const STORAGE_KEY = 'jee_cbt_server_url';
const DEFAULT_NATIVE_SERVER_URL = 'https://jee-main-cbt-xc3u.onrender.com';

export function isNativeApp(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.())
  );
}

export function getServerBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const saved = (localStorage.getItem(STORAGE_KEY) || '').trim().replace(/\/+$/, '');
  if (saved) return saved;
  return isNativeApp() ? DEFAULT_NATIVE_SERVER_URL : '';
}

export function setServerBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const clean = url.trim().replace(/\/+$/, '');
  if (!clean) {
    localStorage.removeItem(STORAGE_KEY);
  } else {
    localStorage.setItem(STORAGE_KEY, clean);
  }
}

export function apiUrl(path: string): string {
  const base = getServerBaseUrl();
  if (!path) return path;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalized}` : normalized;
}
