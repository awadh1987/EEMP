/**
 * EEMP platform authentication (PostgreSQL sessions).
 * Session = HttpOnly cookies set by /api/auth/login; the browser never sees the access token.
 * State-changing calls carry the readable CSRF cookie in `X-CSRF-Token` (installed once via installAuthFetch).
 */
import { wrapLegacy404Response } from './utils/legacyApiGuard';

export interface PlatformUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'super_admin' | 'studio_user';
  isAnonymous: false;
  mustChangePassword?: boolean;
}

export function isPlatformSuperAdminUser(user: PlatformUser | null | undefined): boolean {
  return Boolean(user && user.role === 'super_admin');
}

const SESSION_FLAG = 'eemp_has_session';
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function readCsrfCookie(): string {
  const m = document.cookie.match(/(?:^|;\s*)eemp_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

export function hasStoredPlatformSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(readCsrfCookie()) || localStorage.getItem(SESSION_FLAG) === '1';
  } catch {
    return Boolean(readCsrfCookie());
  }
}

let refreshing: Promise<boolean> | null = null;
let installed = false;

async function refreshSession(nativeFetch: typeof fetch): Promise<boolean> {
  if (!refreshing) {
    refreshing = nativeFetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'X-Requested-With': 'eemp' },
      credentials: 'same-origin',
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        window.setTimeout(() => {
          refreshing = null;
        }, 1000);
      });
  }
  return refreshing;
}

/** Adds the CSRF header to same-origin mutating calls and transparently refreshes an expired access cookie once. */
export function installAuthFetch(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const sameOrigin =
      (url.startsWith('/') && !url.startsWith('//')) ||
      url === window.location.origin ||
      url.startsWith(window.location.origin + '/');
    if (!sameOrigin || !url.includes('/api/')) return nativeFetch(input, init);
    const method = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') || 'GET').toUpperCase();
    const build = (): RequestInit => {
      const headers = new Headers(init?.headers || (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined));
      const csrf = readCsrfCookie();
      if (UNSAFE.has(method) && csrf && !headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', csrf);
      return { ...init, headers, credentials: init?.credentials || 'same-origin' };
    };
    let res = await nativeFetch(input, build());
    const hasAuthHeader = new Headers(init?.headers).has('Authorization');
    if (
      res.status === 401 &&
      !hasAuthHeader &&
      !url.includes('/api/auth/') &&
      localStorage.getItem(SESSION_FLAG) === '1' &&
      !(init?.body instanceof ReadableStream)
    ) {
      if (await refreshSession(nativeFetch)) {
        res = await nativeFetch(input, build());
      } else {
        localStorage.removeItem(SESSION_FLAG);
        window.dispatchEvent(new CustomEvent('eemp:auth-changed', { detail: null }));
      }
    }
    return wrapLegacy404Response(url, res);
  };
}

export async function platformMe(): Promise<PlatformUser | null> {
  if (!hasStoredPlatformSessionHint()) {
    return null;
  }
  try {
    let res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (res.status === 401 && localStorage.getItem(SESSION_FLAG) === '1') {
      const r = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'X-Requested-With': 'eemp' },
        credentials: 'same-origin',
      });
      if (r.ok) res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    }
    if (!res.ok) {
      localStorage.removeItem(SESSION_FLAG);
      return null;
    }
    const data = await res.json();
    localStorage.setItem(SESSION_FLAG, '1');
    return data.user as PlatformUser;
  } catch {
    return null;
  }
}

export async function platformLogin(email: string, password: string): Promise<PlatformUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'eemp' },
    credentials: 'same-origin',
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || 'Sign-in failed') as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  localStorage.setItem(SESSION_FLAG, '1');
  window.dispatchEvent(new CustomEvent('eemp:auth-changed', { detail: data.user }));
  return data.user as PlatformUser;
}

export async function platformLogout(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } finally {
    localStorage.removeItem(SESSION_FLAG);
    window.dispatchEvent(new CustomEvent('eemp:auth-changed', { detail: null }));
  }
}

export function formatAuthError(error: unknown, lang: 'en' | 'ar' = 'en'): string {
  const status = (error as { status?: number } | null)?.status;
  const msg = error instanceof Error ? error.message : String(error || '');
  if (status === 401) return lang === 'ar' ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : 'Invalid email or password.';
  if (status === 423) return lang === 'ar' ? 'الحساب مقفل مؤقتاً. حاول لاحقاً.' : 'Account temporarily locked. Try again later.';
  if (status === 429) return lang === 'ar' ? 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.' : 'Too many attempts. Please wait and retry.';
  return lang === 'ar' ? `فشل تسجيل الدخول: ${msg || 'خطأ غير معروف'}` : `Sign-in failed: ${msg || 'Unknown error'}`;
}

export function requestPlatformLogin(): void {
  window.dispatchEvent(new CustomEvent('eemp:open-login'));
}
