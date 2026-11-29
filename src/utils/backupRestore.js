import { StorageRepository } from '../repositories/StorageRepository';
import { STORAGE_CONFIG } from '../config/storage';
import {
  getLocalSettingsPayload,
  applyRemoteSettingsPayload,
  computePayloadChecksum,
  isSafeSyncKey,
  STANDARD_SCOPED_KEYS
} from '../services/driveSync';
import { syncManager } from '../services/SyncManager';
import { getToken } from './storage';

const BACKUP_FORMAT = 'classroom-hub-backup';

/**
 * Remaps all scoped payload keys from `sourceEmail` to `targetEmail` so a user can safely
 * restore a backup even if email casing or account changed.
 */
function remapPayloadEmail(payload, sourceEmail, targetEmail) {
  const fromEmail = String(sourceEmail || '').toLowerCase().trim();
  const toEmail = String(targetEmail || '').toLowerCase().trim();
  if (!toEmail || !payload || typeof payload !== 'object') return {};

  const remapped = {};
  Object.entries(payload).forEach(([rawKey, val]) => {
    if (typeof val !== 'string') return;
    let nextKey = rawKey;
    if (fromEmail && fromEmail !== toEmail) {
      if (rawKey === `classroom_hub_${fromEmail}_language`) {
        nextKey = `classroom_hub_${toEmail}_language`;
      } else if (rawKey.endsWith(`_${fromEmail}`)) {
        nextKey = `${rawKey.slice(0, rawKey.length - fromEmail.length)}${toEmail}`;
      }
    }
    if (isSafeSyncKey(nextKey, toEmail)) {
      remapped[nextKey] = val;
    }
  });
  return remapped;
}

/**
 * Exports all durable user data for `email` into a verifiable JSON backup bundle.
 * Excludes OAuth tokens and regenerable caches.
 */
export function exportAccountBackup(email) {
  const lowerEmail = String(email || '').toLowerCase().trim();
  if (!lowerEmail) {
    throw new Error('Cannot export backup without an active account email.');
  }

  const payload = getLocalSettingsPayload(lowerEmail);
  const bundle = {
    format: BACKUP_FORMAT,
    schemaVersion: STORAGE_CONFIG.schemaVersion,
    exportedAt: new Date().toISOString(),
    email: lowerEmail,
    checksum: computePayloadChecksum(payload),
    payload
  };

  return {
    bundle,
    json: JSON.stringify(bundle, null, 2),
    fileName: `classroom-hub-backup-${new Date().toISOString().slice(0, 10)}.json`
  };
}

/**
 * Validates a raw JSON backup string for structure, checksum integrity, and allowlisted keys.
 */
export function validateBackupBundle(rawJson) {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return { ok: false, error: 'Backup file is empty.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Invalid backup format.' };
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'Unrecognized backup file (missing Classroom Hub backup signature).' };
  }
  if (!parsed.payload || typeof parsed.payload !== 'object' || Array.isArray(parsed.payload)) {
    return { ok: false, error: 'Backup payload is missing or corrupted.' };
  }

  const schemaVersion = Number(parsed.schemaVersion || 0);
  if (schemaVersion > STORAGE_CONFIG.schemaVersion) {
    return {
      ok: false,
      error: `Backup requires a newer app version (schema v${schemaVersion}). Please update the app first.`
    };
  }

  if (typeof parsed.checksum === 'string' && parsed.checksum.startsWith('fnv1a64:')) {
    const actual = computePayloadChecksum(parsed.payload);
    if (actual !== parsed.checksum) {
      return { ok: false, error: 'Backup integrity check failed (checksum mismatch).' };
    }
  }

  const keyCount = Object.keys(parsed.payload).length;
  return {
    ok: true,
    bundle: parsed,
    stats: {
      email: parsed.email || '',
      exportedAt: parsed.exportedAt || '',
      keyCount
    }
  };
}

/**
 * Restores a validated JSON backup into the active account's scoped storage.
 * Default mode is `'merge'` (CRDT/HLC merge with existing local data so nothing is accidentally lost).
 */
export function importAccountBackup(rawJson, targetEmail, options = {}) {
  const lowerEmail = String(targetEmail || '').toLowerCase().trim();
  if (!lowerEmail) {
    return { ok: false, error: 'No active account selected for restore.' };
  }

  const validation = validateBackupBundle(rawJson);
  if (!validation.ok) {
    return validation;
  }

  const mode = options.mode === 'replace' ? 'replace' : 'merge';
  const incomingRemapped = remapPayloadEmail(validation.bundle.payload, validation.bundle.email, lowerEmail);
  const restoredKeys = Object.keys(incomingRemapped);

  if (restoredKeys.length === 0) {
    return { ok: false, error: 'Backup did not contain any valid Classroom Hub keys for this account.' };
  }

  let finalPayload;
  if (mode === 'replace') {
    const store = StorageRepository.getScopedStorage();
    STANDARD_SCOPED_KEYS.forEach((baseKey) => {
      store.removeItem(`${baseKey}_${lowerEmail}`);
    });
    finalPayload = incomingRemapped;
  } else {
    const currentLocal = getLocalSettingsPayload(lowerEmail);
    finalPayload = syncManager.mergePayloads(currentLocal, incomingRemapped, lowerEmail);
  }

  applyRemoteSettingsPayload(finalPayload, lowerEmail);
  syncManager.markDirty(lowerEmail, 'backup_restore');

  const liveToken = getToken();
  if (liveToken) {
    syncManager.queueSync(liveToken, lowerEmail, { debounceMs: 250 });
  }

  return {
    ok: true,
    mode,
    restoredKeyCount: restoredKeys.length,
    stats: validation.stats
  };
}

/**
 * Returns formatted storage usage stats for Settings UI.
 */
export function getStorageUsageReport(email = '') {
  const stats = StorageRepository.getStorageUsageStats(email);
  const totalKb = Math.round((stats.totalBytes / 1024) * 10) / 10;
  const durableKb = Math.round((stats.durableBytes / 1024) * 10) / 10;
  const cacheKb = Math.round((stats.cacheBytes / 1024) * 10) / 10;
  const aiChatKb = Math.round((stats.aiChatBytes / 1024) * 10) / 10;
  const percentUsed = Math.min(100, Math.round((stats.totalBytes / stats.quotaBytes) * 1000) / 10);

  return {
    ...stats,
    totalKb,
    durableKb,
    cacheKb,
    aiChatKb,
    percentUsed,
    pendingSyncCount: email ? syncManager.getPendingCount(email) : 0
  };
}
