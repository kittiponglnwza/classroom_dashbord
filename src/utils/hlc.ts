import { StorageRepository } from '../repositories/StorageRepository';

export interface ParsedHlc {
  ts: number;
  cnt: number;
  dev: string;
}

export type HlcInput = string | number | null | undefined;

const DEVICE_ID_KEY = 'classroom_hub_device_id';
const HLC_PATTERN = /^(\d{13,16}):(\d{1,6}):([a-zA-Z0-9_-]*)$/;

let lastTs = 0;
let lastCnt = 0;
let cachedDeviceId = '';

function generateDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `dev_${hex}`;
    }
  } catch {
    // Fallback to Math.random below
  }
  return `dev_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

/**
 * Returns a stable device identifier stored in the active scoped storage
 * (`localStorage` when Remember Me is enabled, `sessionStorage` in Public PC mode).
 */
export function getDeviceId(): string {
  try {
    const store = StorageRepository.getScopedStorage();
    const stored = store.getItem(DEVICE_ID_KEY);
    if (stored && /^dev_[a-zA-Z0-9_-]{4,32}$/.test(stored)) {
      cachedDeviceId = stored;
      return stored;
    }
    const created = generateDeviceId();
    store.setItem(DEVICE_ID_KEY, created);
    if (typeof localStorage !== 'undefined' && store !== localStorage) {
      localStorage.removeItem(DEVICE_ID_KEY);
    }
    cachedDeviceId = created;
    return created;
  } catch {
    if (!cachedDeviceId) {
      cachedDeviceId = generateDeviceId();
    }
    return cachedDeviceId;
  }
}

/**
 * Parses an HLC string (`001795958400000:0001:dev_a1b2`), an ISO timestamp string,
 * or a numeric epoch ms value into `{ ts, cnt, dev }`.
 */
export function parseHlc(value: HlcInput): ParsedHlc {
  if (value === null || value === undefined || value === '') {
    return { ts: 0, cnt: 0, dev: '' };
  }
  if (typeof value === 'number') {
    return { ts: Number.isFinite(value) && value > 0 ? Math.floor(value) : 0, cnt: 0, dev: '' };
  }
  const str = String(value).trim();
  if (!str) return { ts: 0, cnt: 0, dev: '' };

  const match = str.match(HLC_PATTERN);
  if (match) {
    return {
      ts: Number(match[1]) || 0,
      cnt: Number(match[2]) || 0,
      dev: match[3] || '',
    };
  }

  const parsedMs = Date.parse(str);
  if (Number.isFinite(parsedMs) && parsedMs > 0) {
    return { ts: parsedMs, cnt: 0, dev: '' };
  }

  return { ts: 0, cnt: 0, dev: '' };
}

export function formatHlc({ ts, cnt, dev }: ParsedHlc): string {
  const safeTs = Math.max(0, Math.floor(Number(ts) || 0));
  const safeCnt = Math.max(0, Math.floor(Number(cnt) || 0));
  const safeDev = String(dev || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `${String(safeTs).padStart(15, '0')}:${String(safeCnt).padStart(4, '0')}:${safeDev}`;
}

/**
 * Generates the next strictly monotonic Hybrid Logical Clock string for a local mutation.
 */
export function nextHlc(nowMs: number = Date.now(), deviceIdOverride: string = ''): string {
  const physical = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  if (physical > lastTs) {
    lastTs = physical;
    lastCnt = 0;
  } else {
    lastCnt += 1;
  }
  const dev = deviceIdOverride || getDeviceId();
  return formatHlc({ ts: lastTs, cnt: lastCnt, dev });
}

/**
 * Advances the local HLC upon observing a remote HLC or timestamp so subsequent local
 * mutations are causally ordered strictly after the received remote state, even under clock skew.
 */
export function receiveHlc(remoteValue: HlcInput, nowMs: number = Date.now()): string | null {
  const remote = parseHlc(remoteValue);
  if (remote.ts <= 0) return null;

  const physical = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const prevTs = lastTs;

  if (physical > prevTs && physical > remote.ts) {
    lastTs = physical;
    lastCnt = 0;
  } else if (prevTs === remote.ts) {
    lastTs = prevTs;
    lastCnt = Math.max(lastCnt, remote.cnt) + 1;
  } else if (remote.ts > prevTs) {
    lastTs = remote.ts;
    lastCnt = remote.cnt + 1;
  } else {
    lastTs = prevTs;
    lastCnt = lastCnt + 1;
  }
  return formatHlc({ ts: lastTs, cnt: lastCnt, dev: getDeviceId() });
}

/**
 * Deterministic total-order comparator for HLC strings, legacy ISO timestamps, or numeric epoch ms.
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareHlc(a: HlcInput, b: HlcInput): -1 | 0 | 1 {
  const pa = parseHlc(a);
  const pb = parseHlc(b);
  if (pa.ts !== pb.ts) return pa.ts > pb.ts ? 1 : -1;
  if (pa.cnt !== pb.cnt) return pa.cnt > pb.cnt ? 1 : -1;
  if (pa.dev !== pb.dev) return pa.dev > pb.dev ? 1 : -1;
  return 0;
}

/**
 * Extracts the physical epoch millisecond component from an HLC string, ISO string, or number.
 */
export function hlcTimestampMs(value: HlcInput): number {
  return parseHlc(value).ts;
}

/**
 * Resets in-memory HLC clock state (intended for deterministic unit tests).
 */
export function resetHlcState(overrideDeviceId: string = ''): void {
  lastTs = 0;
  lastCnt = 0;
  cachedDeviceId = overrideDeviceId;
  if (overrideDeviceId) {
    try {
      StorageRepository.getScopedStorage().setItem(DEVICE_ID_KEY, overrideDeviceId);
    } catch {
      // Ignore storage errors
    }
  }
}
