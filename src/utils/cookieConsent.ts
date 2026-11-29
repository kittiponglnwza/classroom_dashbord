const CONSENT_COOKIE_NAME = 'classroom_hub_consent';
const CONSENT_STORAGE_KEY = 'classroom_hub_cookie_consent';
const CONSENT_VERSION = 1;
const CONSENT_MAX_AGE_SECONDS = 365 * 24 * 60 * 60; // 365 days
export const CONSENT_CHANGE_EVENT = 'classroom-hub-consent-changed';

export interface CookieConsentRecord {
  version: number;
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  status: string;
  updatedAt: string;
  expiresAt: number;
}

export interface SaveCookieConsentOptions {
  preferences?: boolean;
  analytics?: boolean;
  status?: string;
}

function notifyConsentChanged(): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT));
  } catch {
    // Ignore environments without CustomEvent support.
  }
}

/**
 * Builds RFC 6265 compliant cookie attribute string for client-managed consent cookie.
 * Note: HttpOnly is a server-only response header flag and cannot be set via document.cookie.
 */
export function buildConsentCookieAttributes(
  maxAgeSeconds: number = CONSENT_MAX_AGE_SECONDS,
  protocol: string = typeof window !== 'undefined' ? window.location?.protocol : 'http:'
): string {
  const expiresDate = new Date(Date.now() + maxAgeSeconds * 1000).toUTCString();
  const parts = [
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${expiresDate}`,
    'SameSite=Lax',
  ];
  if (protocol === 'https:') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function readConsentFromCookie(): unknown {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${CONSENT_COOKIE_NAME}=`));
  if (!match) return null;
  try {
    const rawValue = decodeURIComponent(match.slice(CONSENT_COOKIE_NAME.length + 1));
    return JSON.parse(rawValue);
  } catch {
    return null;
  }
}

function readConsentFromStorage(): unknown {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isValidConsentRecord(record: unknown): record is CookieConsentRecord {
  if (!record || typeof record !== 'object') return false;
  const candidate = record as Record<string, unknown>;
  if (candidate.version !== CONSENT_VERSION) return false;
  if (candidate.necessary !== true) return false;
  if (typeof candidate.preferences !== 'boolean' || typeof candidate.analytics !== 'boolean') return false;
  if (typeof candidate.expiresAt !== 'number' || Date.now() >= candidate.expiresAt) return false;
  return true;
}

function writeConsentCookie(record: CookieConsentRecord): void {
  if (typeof document === 'undefined') return;
  const remainingSeconds = Math.max(1, Math.floor((record.expiresAt - Date.now()) / 1000));
  const attrs = buildConsentCookieAttributes(remainingSeconds);
  const encoded = encodeURIComponent(JSON.stringify(record));
  document.cookie = `${CONSENT_COOKIE_NAME}=${encoded}; ${attrs}`;
}

function writeConsentStorage(record: CookieConsentRecord): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors; cookie still persists consent.
  }
}

/**
 * Removes any non-essential first-party cookies when the user rejects optional cookies.
 */
export function purgeOptionalCookies(): void {
  if (typeof document === 'undefined' || !document.cookie) return;
  const cookies = document.cookie.split('; ');
  cookies.forEach((entry) => {
    const eqIdx = entry.indexOf('=');
    const name = (eqIdx >= 0 ? entry.slice(0, eqIdx) : entry).trim();
    if (!name || name === CONSENT_COOKIE_NAME) return;
    document.cookie = `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
  });
}

/**
 * Reads persisted cookie consent from first-party cookie or localStorage fallback.
 * Re-synchronizes both stores if one was cleared while the other remains valid.
 */
export function getCookieConsent(): CookieConsentRecord | null {
  const fromCookie = readConsentFromCookie();
  const fromStorage = readConsentFromStorage();

  const cookieValid = isValidConsentRecord(fromCookie);
  const storageValid = isValidConsentRecord(fromStorage);

  if (cookieValid && storageValid) {
    return fromCookie;
  }
  if (cookieValid && !storageValid) {
    writeConsentStorage(fromCookie);
    return fromCookie;
  }
  if (!cookieValid && storageValid) {
    writeConsentCookie(fromStorage);
    return fromStorage;
  }

  if (fromCookie || fromStorage) {
    clearCookieConsent();
  }
  return null;
}

/**
 * Persists the user's cookie consent choice across refreshes and browser restarts.
 */
export function saveCookieConsent({
  preferences = true,
  analytics = false,
  status = 'custom',
}: SaveCookieConsentOptions = {}): CookieConsentRecord {
  const now = Date.now();
  const record: CookieConsentRecord = {
    version: CONSENT_VERSION,
    necessary: true,
    preferences: Boolean(preferences),
    analytics: Boolean(analytics),
    status,
    updatedAt: new Date(now).toISOString(),
    expiresAt: now + CONSENT_MAX_AGE_SECONDS * 1000,
  };

  writeConsentCookie(record);
  writeConsentStorage(record);

  if (!record.analytics) {
    purgeOptionalCookies();
  }
  if (!record.preferences && typeof localStorage !== 'undefined') {
    localStorage.removeItem('classroom_hub_language');
    localStorage.removeItem('hide_welcome_banner');
  }

  notifyConsentChanged();
  return record;
}

export function clearCookieConsent(): void {
  if (typeof document !== 'undefined') {
    document.cookie = `${CONSENT_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(CONSENT_STORAGE_KEY);
  }
  notifyConsentChanged();
}

/**
 * Returns true only when the user has explicitly opted in to optional analytics.
 */
export function hasAnalyticsConsent(): boolean {
  return getCookieConsent()?.analytics === true;
}

export const COOKIE_CONSENT_CONSTANTS = {
  CONSENT_COOKIE_NAME,
  CONSENT_STORAGE_KEY,
  CONSENT_CHANGE_EVENT,
  CONSENT_VERSION,
  CONSENT_MAX_AGE_SECONDS,
} as const;
