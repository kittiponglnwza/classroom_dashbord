import { httpClient } from '../utils/httpClient';
import { StorageRepository } from '../repositories/StorageRepository';
import { STORAGE_CONFIG } from '../config/storage';
import { SYNC_CONFIG } from '../config/sync';
import { getActiveEmail } from '../utils/storage';
import { getDeviceId } from '../utils/hlc';
import { logger } from '../utils/logger';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const SYNC_FILE_NAME = 'classroom_hub_sync_settings.json';
const DEVICE_FILE_PREFIX = 'ch_dev_';
const MAX_RECOVERY_REVISIONS = 5;

// Per-email metadata/payload cache to skip redundant alt=media downloads when Drive files & local state are unchanged
const driveSyncStateCache = new Map();

export const clearDriveSyncCache = (email = '') => {
  const lower = String(email || '').toLowerCase().trim();
  if (lower) {
    driveSyncStateCache.delete(lower);
  } else {
    driveSyncStateCache.clear();
  }
};

const KEYS = STORAGE_CONFIG.keys;

/**
 * Durable user-scoped keys synced to Google Drive appDataFolder.
 * Regenerable API caches (resources, topics) are intentionally excluded so Drive payloads stay small
 * and fit safely within the 64 KiB pagehide keepalive limit.
 */
export const STANDARD_SCOPED_KEYS = [
  KEYS.assignments,
  KEYS.hiddenCourses,
  KEYS.pinnedItems,
  KEYS.schedule,
  KEYS.exams,
  'classroom_hub_enable_email_alerts',
  'classroom_hub_alert_settings',
  'classroom_hub_sunday_digest_time',
  'classroom_hub_notification_history',
  'classroom_hub_sent_notifications',
  'classroom_hub_notification_ledger',
  'classroom_hub_notification_snapshot',
  'classroom_hub_discord_telemetry',
  'classroom_hub_daily_email_limit',
  'classroom_hub_deleted_ids',
  'classroom_hub_pref_hlc',
  KEYS.profile,
  KEYS.lastSync,
  KEYS.academic,
  KEYS.courseNotes
];

const LEGACY_IGNORED_SYNC_KEYS = [
  KEYS.resources,
  KEYS.topics
];

const isLegacyIgnoredSyncKey = (fullKey, expectedEmail = '') => {
  if (typeof fullKey !== 'string' || !fullKey.startsWith('classroom_hub_')) return false;
  const lowerEmail = expectedEmail ? expectedEmail.toLowerCase().trim() : '';
  if (lowerEmail) {
    return LEGACY_IGNORED_SYNC_KEYS.some(prefix => fullKey === `${prefix}_${lowerEmail}`);
  }
  return LEGACY_IGNORED_SYNC_KEYS.some(prefix => fullKey.startsWith(`${prefix}_`));
};

export const isSafeSyncKey = (fullKey, expectedEmail = '') => {
  if (typeof fullKey !== 'string' || !fullKey.startsWith('classroom_hub_')) return false;
  const lowerEmail = expectedEmail ? expectedEmail.toLowerCase().trim() : '';
  if (lowerEmail) {
    if (fullKey === `classroom_hub_${lowerEmail}_language`) return true;
    return STANDARD_SCOPED_KEYS.some(prefix => fullKey === `${prefix}_${lowerEmail}`);
  }
  return STANDARD_SCOPED_KEYS.some(prefix => fullKey.startsWith(`${prefix}_`)) || fullKey.endsWith('_language');
};

const canonicalPayloadString = (payload) => {
  if (!payload || typeof payload !== 'object') return '{}';
  const sorted = {};
  Object.keys(payload).sort().forEach(k => {
    sorted[k] = payload[k];
  });
  return JSON.stringify(sorted);
};

/**
 * Deterministic, synchronous dual-32-bit FNV-1a checksum over canonical payload JSON.
 * Works identically in browsers, pagehide keepalive flushes, and Node/jsdom tests.
 */
export const computePayloadChecksum = (payload) => {
  const input = canonicalPayloadString(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (ch + (i & 0xff));
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `fnv1a64:${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
};

const emitSyncAlert = (detail) => {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('classroom_hub_sync_alert', { detail }));
  }
};

const createCorruptionError = (fileId, reason, cause) => {
  const err = new Error(`Corrupted Drive sync payload in ${fileId}: ${reason}`);
  err.name = 'DriveCorruptionError';
  err.code = 'DRIVE_CORRUPTED_JSON';
  err.fileId = fileId;
  if (cause) err.cause = cause;
  return err;
};

const createDowngradeError = (requiredVersion) => {
  const err = new Error(
    `Cloud sync data requires app schema v${requiredVersion} (current v${STORAGE_CONFIG.schemaVersion}). Please refresh to update.`
  );
  err.name = 'DriveSchemaDowngradeError';
  err.code = 'SCHEMA_TOO_NEW';
  err.requiredVersion = requiredVersion;
  return err;
};

/**
 * Strips discordWebhookUrl from a serialized alert_settings SyncRecord when
 * the user enabled device-only webhook storage (`syncWebhookToDrive === false`).
 */
function stripLocalOnlyWebhookForUpload(rawSerialized) {
  if (typeof rawSerialized !== 'string') return rawSerialized;
  try {
    const parsed = JSON.parse(rawSerialized);
    const settingsObj = parsed && typeof parsed === 'object' && parsed.data ? parsed.data : parsed;
    if (settingsObj && typeof settingsObj === 'object' && settingsObj.syncWebhookToDrive === false) {
      if (!settingsObj.discordWebhookUrl) return rawSerialized;
      const sanitizedData = { ...settingsObj, discordWebhookUrl: '' };
      return JSON.stringify(parsed?.data ? { ...parsed, data: sanitizedData } : sanitizedData);
    }
  } catch {
    // Ignore malformed JSON
  }
  return rawSerialized;
}

/**
 * Preserves a device-only local discordWebhookUrl when applying a remote payload.
 */
function preserveLocalOnlyWebhookOnApply(existingRaw, incomingRaw) {
  if (typeof existingRaw !== 'string' || typeof incomingRaw !== 'string') return incomingRaw;
  try {
    const localParsed = JSON.parse(existingRaw);
    const localData = localParsed?.data || localParsed;
    if (localData && localData.syncWebhookToDrive === false && localData.discordWebhookUrl) {
      const remoteParsed = JSON.parse(incomingRaw);
      const remoteData = remoteParsed?.data || remoteParsed;
      if (remoteData && typeof remoteData === 'object') {
        const mergedData = {
          ...remoteData,
          syncWebhookToDrive: false,
          discordWebhookUrl: localData.discordWebhookUrl,
        };
        return JSON.stringify(remoteParsed?.data ? { ...remoteParsed, data: mergedData } : mergedData);
      }
    }
  } catch {
    // Ignore malformed JSON
  }
  return incomingRaw;
}

const stripLegacyKeysFromPayload = (payload, lowerEmail) => {
  if (!payload || typeof payload !== 'object') return null;
  const cleaned = {};
  Object.keys(payload).forEach(k => {
    if (!isLegacyIgnoredSyncKey(k, lowerEmail)) {
      cleaned[k] = payload[k];
    }
  });
  return cleaned;
};

const preparePayloadForUpload = (payload, lowerEmail) => {
  const uploadPayload = { ...payload };
  const alertKey = `classroom_hub_alert_settings_${lowerEmail}`;
  if (uploadPayload[alertKey]) {
    uploadPayload[alertKey] = stripLocalOnlyWebhookForUpload(uploadPayload[alertKey]);
  }
  return uploadPayload;
};

const buildSyncEnvelope = (payload, timestamp) => ({
  version: STORAGE_CONFIG.schemaVersion,
  minReaderVersion: 2,
  checksum: computePayloadChecksum(payload),
  deviceId: getDeviceId(),
  timestamp,
  payload
});

const validateDownloadedEnvelope = (data, fileId) => {
  if (data === null || data === undefined) return null;
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw createCorruptionError(fileId, 'Unexpected non-object envelope');
  }

  // Schema downgrade guard: never allow an older app tab to overwrite newer cloud schema
  const minReader = Number(data.minReaderVersion ?? data.version ?? 0);
  if (Number.isFinite(minReader) && minReader > STORAGE_CONFIG.schemaVersion) {
    throw createDowngradeError(minReader);
  }

  if (data.payload !== undefined && data.payload !== null) {
    if (typeof data.payload !== 'object' || Array.isArray(data.payload)) {
      throw createCorruptionError(fileId, 'Invalid payload field');
    }
    if (typeof data.checksum === 'string' && data.checksum.startsWith('fnv1a64:')) {
      const actual = computePayloadChecksum(data.payload);
      if (actual !== data.checksum) {
        throw createCorruptionError(fileId, `Checksum mismatch (expected ${data.checksum}, got ${actual})`);
      }
    }
  }
  return data;
};

/**
 * Collects all durable user-scoped storage raw string data into a payload object.
 */
export const getLocalSettingsPayload = (email) => {
  const store = StorageRepository.getScopedStorage();
  const payload = {};
  const lowerEmail = email.toLowerCase().trim();
  const alertKey = `classroom_hub_alert_settings_${lowerEmail}`;

  // 1. Standard durable scoped keys
  STANDARD_SCOPED_KEYS.forEach(baseKey => {
    const key = `${baseKey}_${lowerEmail}`;
    const value = store.getItem(key);
    if (value !== null) {
      payload[key] = key === alertKey ? stripLocalOnlyWebhookForUpload(value) : value;
    }
  });

  // 2. Special language key (scoped storage first; falls back to legacy localStorage only when persistent)
  const langKey = `classroom_hub_${lowerEmail}_language`;
  const langValue = store.getItem(langKey) ?? (typeof localStorage !== 'undefined' && store === localStorage ? localStorage.getItem(langKey) : null);
  if (langValue !== null) {
    payload[langKey] = langValue;
  }

  return payload;
};

/**
 * Applies a remote settings payload to scoped storage with key allowlist validation.
 */
export const applyRemoteSettingsPayload = (payload, expectedEmail = '') => {
  if (!payload || typeof payload !== 'object') return;
  const store = StorageRepository.getScopedStorage();
  const lowerExpected = expectedEmail ? expectedEmail.toLowerCase().trim() : '';
  const alertKey = lowerExpected ? `classroom_hub_alert_settings_${lowerExpected}` : '';

  StorageRepository.beginRemoteApply();
  try {
    Object.keys(payload).forEach(fullKey => {
      if (isLegacyIgnoredSyncKey(fullKey, expectedEmail)) {
        return;
      }
      if (!isSafeSyncKey(fullKey, expectedEmail)) {
        logger.warn(`[Drive Sync] Ignoring unexpected key in remote payload: ${fullKey}`);
        return;
      }
      if (typeof payload[fullKey] === 'string') {
        const valueToWrite =
          fullKey === alertKey
            ? preserveLocalOnlyWebhookOnApply(store.getItem(fullKey), payload[fullKey])
            : payload[fullKey];
        store.setItem(fullKey, valueToWrite);
      }
    });
    StorageRepository.clearMemoryCache();
  } finally {
    StorageRepository.endRemoteApply();
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('classroom_hub_remote_applied', {
      detail: { email: lowerExpected }
    }));
  }
};

const getDeviceFileName = (deviceId = getDeviceId()) => `${DEVICE_FILE_PREFIX}${deviceId}.json`;

const getFileRevKey = (file) => `${file?.headRevisionId || ''}|${file?.modifiedTime || ''}`;

const computeFilesSignature = (files) =>
  (files || [])
    .map(f => `${f?.id || ''}:${getFileRevKey(f)}`)
    .sort()
    .join(',');

/**
 * Checks Google Drive appDataFolder for the base sync snapshot and single-writer per-device files (newest first).
 */
async function findSyncFiles(accessToken) {
  const q = encodeURIComponent(`(name='${SYNC_FILE_NAME}' or name contains '${DEVICE_FILE_PREFIX}') and trashed=false`);
  const url = `${DRIVE_FILES_URL}?spaces=appDataFolder&q=${q}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,headRevisionId,version)`;

  const headers = { 'Authorization': `Bearer ${accessToken}` };
  const data = await httpClient.request(url, { headers });
  return Array.isArray(data?.files) ? data.files : [];
}

/**
 * Creates a named sync file in Google Drive appDataFolder and uploads content.
 */
async function createNamedSyncFileWithContent(accessToken, fileName, payload, timestamp, options = {}) {
  const metadata = {
    name: fileName,
    parents: ['appDataFolder']
  };

  const content = JSON.stringify(buildSyncEnvelope(payload, timestamp));
  const boundary = '----ClassroomHubSyncBoundary';
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const url = `${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,name,modifiedTime,headRevisionId,version`;
  const reqOptions = {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body
  };
  if (options.keepalive && body.length < 60000) {
    reqOptions.keepalive = true;
  }
  return await httpClient.request(url, reqOptions);
}

/**
 * Uploads settings payload to an existing sync file.
 */
async function uploadSyncFileContent(accessToken, fileId, payload, timestamp, options = {}) {
  const url = `${DRIVE_UPLOAD_URL}/${fileId}?uploadType=media&fields=id,name,modifiedTime,headRevisionId,version`;
  const body = JSON.stringify(buildSyncEnvelope(payload, timestamp));
  const reqOptions = {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body
  };
  if (options.keepalive && body.length < 60000) {
    reqOptions.keepalive = true;
  }

  return await httpClient.request(url, reqOptions);
}

/**
 * Deletes a stale or duplicate file from Google Drive appDataFolder (best-effort).
 */
async function deleteSyncFile(accessToken, fileId) {
  if (!accessToken || !fileId) return false;
  const url = `${DRIVE_FILES_URL}/${fileId}`;
  try {
    await httpClient.request(url, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });
    return true;
  } catch (err) {
    logger.warn(`[Drive Sync] Failed deleting redundant Drive file ${fileId}:`, err?.message || err);
    return false;
  }
}

/**
 * Downloads and validates the content of a Drive sync file.
 * Never returns null on JSON corruption or checksum mismatch, preventing destructive overwrites.
 */
async function downloadSyncFileContent(accessToken, fileId) {
  const url = `${DRIVE_FILES_URL}/${fileId}?alt=media`;
  try {
    const data = await httpClient.request(url, {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });
    return validateDownloadedEnvelope(data || null, fileId);
  } catch (e) {
    if (e instanceof SyntaxError) {
      throw createCorruptionError(fileId, e.message, e);
    }
    throw e;
  }
}

/**
 * Attempts to recover a valid prior snapshot via Google Drive Revisions API
 * when the head revision of `classroom_hub_sync_settings.json` is corrupted.
 */
async function recoverFromDriveRevisions(accessToken, fileId) {
  try {
    const listUrl = `${DRIVE_FILES_URL}/${fileId}/revisions?fields=revisions(id,modifiedTime)`;
    const revList = await httpClient.request(listUrl, {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });
    const revisions = Array.isArray(revList?.revisions) ? revList.revisions : [];
    // Drive returns revisions oldest -> newest; skip the corrupted head (last element) and try up to 5 prior revisions
    const candidates = revisions.slice(0, -1).reverse().slice(0, MAX_RECOVERY_REVISIONS);
    for (const rev of candidates) {
      if (!rev?.id) continue;
      try {
        const revUrl = `${DRIVE_FILES_URL}/${fileId}/revisions/${rev.id}?alt=media`;
        const revData = await httpClient.request(revUrl, {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        const validated = validateDownloadedEnvelope(revData || null, `${fileId}@rev:${rev.id}`);
        if (validated?.payload && typeof validated.payload === 'object') {
          logger.warn(`[Drive Sync] Recovered valid snapshot for ${fileId} from Drive revision ${rev.id}.`);
          emitSyncAlert({ type: 'recovered_revision', fileId, revisionId: rev.id });
          return validated;
        }
      } catch (revErr) {
        if (revErr?.code === 'SCHEMA_TOO_NEW') throw revErr;
        logger.debug(`[Drive Sync] Skipping corrupted/unreadable revision ${rev.id}:`, revErr?.message || revErr);
      }
    }
  } catch (err) {
    if (err?.code === 'SCHEMA_TOO_NEW') throw err;
    logger.warn(`[Drive Sync] Revisions API recovery unavailable for ${fileId}:`, err?.message || err);
  }
  return null;
}

/**
 * Synchronizes local settings with Google Drive appDataFolder.
 * Supports Single-Writer Per-Device files (`ch_dev_<deviceId>.json`) + periodic compaction into
 * the backward-compatible `classroom_hub_sync_settings.json` base snapshot, payload checksums,
 * schema downgrade protection, and Google Drive Revisions recovery.
 */
export async function syncSettingsWithDrive(accessToken, email, mergeCallback, options = {}) {
  if (!accessToken || !email) return false;

  const lowerEmail = email.toLowerCase().trim();
  const initialActiveEmail = getActiveEmail();
  const isAccountStillConsistent = () =>
    initialActiveEmail !== lowerEmail || getActiveEmail() === lowerEmail;
  const timeKey = `classroom_hub_settings_last_updated_${lowerEmail}`;

  try {
    logger.info('[Drive Sync] Querying sync files on Google Drive...');
    const files = await findSyncFiles(accessToken);
    if (!isAccountStillConsistent()) {
      logger.warn('[Drive Sync] Active account changed during metadata fetch; aborting sync.');
      return false;
    }

    const deviceFiles = files.filter(f => typeof f?.name === 'string' && f.name.startsWith(DEVICE_FILE_PREFIX));
    const baseFiles = files.filter(f => !f?.name || f.name === SYNC_FILE_NAME);
    const primaryBaseFile = baseFiles.length > 0 ? baseFiles[0] : null;

    if (!primaryBaseFile && deviceFiles.length === 0) {
      logger.info('[Drive Sync] Sync file not found. Creating new sync file...');
      const localPayload = getLocalSettingsPayload(lowerEmail);
      const now = new Date().toISOString();
      const createdFile = await createNamedSyncFileWithContent(accessToken, SYNC_FILE_NAME, localPayload, now, options);
      StorageRepository.getScopedStorage().setItem(timeKey, now);
      if (createdFile?.id && (createdFile?.headRevisionId || createdFile?.modifiedTime)) {
        const revKey = getFileRevKey(createdFile);
        const filePayloads = new Map([[createdFile.id, { revKey, payload: localPayload }]]);
        driveSyncStateCache.set(lowerEmail, {
          filesSignature: computeFilesSignature([createdFile]),
          filePayloads,
          serialized: canonicalPayloadString(localPayload)
        });
      } else {
        driveSyncStateCache.delete(lowerEmail);
      }
      logger.info('[Drive Sync] Initial settings pushed successfully.');
      return false;
    }

    const preDownloadLocal = getLocalSettingsPayload(lowerEmail);
    const preDownloadSerialized = canonicalPayloadString(preDownloadLocal);
    const cachedMeta = driveSyncStateCache.get(lowerEmail);
    const filesSignature = computeFilesSignature(files);
    if (
      baseFiles.length <= 1 &&
      !options.compact &&
      cachedMeta &&
      filesSignature &&
      cachedMeta.filesSignature === filesSignature &&
      cachedMeta.serialized === preDownloadSerialized
    ) {
      logger.debug('[Drive Sync] Skipping download; all Drive file revisions and local state unchanged.');
      return false;
    }

    const nextFilePayloads = new Map();
    const cachedFilePayloads = cachedMeta?.filePayloads || new Map();

    const fetchOrCachedPayload = async (fileObj, allowRevisionRecovery = false) => {
      if (!fileObj?.id) return null;
      const revKey = getFileRevKey(fileObj);
      const cached = cachedFilePayloads.get(fileObj.id);
      if (cached && revKey && cached.revKey === revKey && cached.payload) {
        nextFilePayloads.set(fileObj.id, cached);
        return cached.payload;
      }

      let downloaded;
      try {
        downloaded = await downloadSyncFileContent(accessToken, fileObj.id);
      } catch (err) {
        if (err?.code === 'SCHEMA_TOO_NEW') {
          emitSyncAlert({ type: 'schema_too_new', requiredVersion: err.requiredVersion });
          throw err;
        }
        if (err?.code === 'DRIVE_CORRUPTED_JSON' && allowRevisionRecovery) {
          const recovered = await recoverFromDriveRevisions(accessToken, fileObj.id);
          if (recovered?.payload) {
            downloaded = recovered;
          } else {
            emitSyncAlert({ type: 'corrupted_aborted', fileId: fileObj.id });
            throw err;
          }
        } else {
          throw err;
        }
      }

      const cleaned = stripLegacyKeysFromPayload(downloaded?.payload || null, lowerEmail);
      if (cleaned && revKey) {
        nextFilePayloads.set(fileObj.id, { revKey, payload: cleaned });
      }
      return cleaned;
    };

    logger.info('[Drive Sync] Downloading changed remote state...');
    const duplicateBaseFiles = baseFiles.length > 1
      ? baseFiles.slice(1, 5).filter((f) => Boolean(f?.id))
      : [];
    const sortedDeviceFiles = [...deviceFiles]
      .filter((f) => Boolean(f?.id))
      .sort((a, b) =>
        String(a?.name || a?.id || '').localeCompare(String(b?.name || b?.id || ''))
      );

    // Download base snapshot, duplicate base files, and all per-device files in parallel (1 round-trip)
    const [baseSettled, dupSettledList, devSettledList] = await Promise.all([
      primaryBaseFile
        ? fetchOrCachedPayload(primaryBaseFile, true).then(
            (value) => ({ status: 'fulfilled', value }),
            (reason) => ({ status: 'rejected', reason })
          )
        : Promise.resolve({ status: 'fulfilled', value: null }),
      Promise.allSettled(duplicateBaseFiles.map((dupFile) => fetchOrCachedPayload(dupFile, false))),
      Promise.allSettled(sortedDeviceFiles.map((devFile) => fetchOrCachedPayload(devFile, false))),
    ]);

    if (baseSettled.status === 'rejected') {
      throw baseSettled.reason;
    }

    let basePayload = baseSettled.value;
    if (!isAccountStillConsistent()) {
      logger.warn('[Drive Sync] Active account changed during download; aborting apply/upload.');
      return false;
    }

    let combinedRemotePayload = basePayload;
    let mergedDuplicateFile = false;
    const duplicateBaseIdsToDelete = [];

    // Reconcile accidental duplicate base sync files deterministically
    duplicateBaseFiles.forEach((dupFile, idx) => {
      const settled = dupSettledList[idx];
      if (settled?.status === 'rejected') {
        const dupErr = settled.reason;
        if (dupErr?.code === 'SCHEMA_TOO_NEW') throw dupErr;
        logger.warn('[Drive Sync] Failed reading duplicate sync file:', dupErr?.message || dupErr);
        return;
      }
      const dupPayload = settled?.value;
      if (dupPayload) {
        combinedRemotePayload = combinedRemotePayload
          ? mergeCallback(combinedRemotePayload, dupPayload, lowerEmail)
          : dupPayload;
        mergedDuplicateFile = true;
      }
      duplicateBaseIdsToDelete.push(dupFile.id);
    });

    // Merge all Single-Writer Per-Device files deterministically in sorted name/id order
    sortedDeviceFiles.forEach((devFile, idx) => {
      const settled = devSettledList[idx];
      if (settled?.status === 'rejected') {
        const devErr = settled.reason;
        if (devErr?.code === 'SCHEMA_TOO_NEW') throw devErr;
        logger.warn(`[Drive Sync] Skipping unreadable device sync file ${devFile.name || devFile.id}:`, devErr?.message || devErr);
        return;
      }
      const devPayload = settled?.value;
      if (devPayload) {
        combinedRemotePayload = combinedRemotePayload
          ? mergeCallback(combinedRemotePayload, devPayload, lowerEmail)
          : devPayload;
      }
    });

    if (!isAccountStillConsistent()) {
      logger.warn('[Drive Sync] Active account changed before local merge; aborting.');
      return false;
    }

    // Re-read fresh local payload right after async downloads so mid-flight local edits are preserved
    const localPayload = getLocalSettingsPayload(lowerEmail);

    if (!combinedRemotePayload) {
      logger.info('[Drive Sync] Remote sync file was empty. Uploading current state...');
      const now = new Date().toISOString();
      const targetId = primaryBaseFile?.id;
      const uploadedFile = targetId
        ? await uploadSyncFileContent(accessToken, targetId, localPayload, now, options)
        : await createNamedSyncFileWithContent(accessToken, SYNC_FILE_NAME, localPayload, now, options);
      StorageRepository.getScopedStorage().setItem(timeKey, now);
      if (uploadedFile?.id && (uploadedFile?.headRevisionId || uploadedFile?.modifiedTime)) {
        const revKey = getFileRevKey(uploadedFile);
        driveSyncStateCache.set(lowerEmail, {
          filesSignature: computeFilesSignature([uploadedFile]),
          filePayloads: new Map([[uploadedFile.id, { revKey, payload: localPayload }]]),
          serialized: canonicalPayloadString(localPayload)
        });
      } else {
        driveSyncStateCache.delete(lowerEmail);
      }
      return false;
    }

    // Deterministic CRDT / HLC merge
    const mergedPayload = mergeCallback(localPayload, combinedRemotePayload, lowerEmail);

    const localSerialized = canonicalPayloadString(localPayload);
    const combinedRemoteSerialized = canonicalPayloadString(combinedRemotePayload);
    const baseSerialized = canonicalPayloadString(basePayload || {});
    const mergedSerialized = canonicalPayloadString(mergedPayload);

    const localIsOutOfSync = localSerialized !== mergedSerialized;
    const remoteIsOutOfSync = mergedDuplicateFile || combinedRemoteSerialized !== mergedSerialized;

    let appliedRemote = false;

    if (localIsOutOfSync) {
      logger.info('[Drive Sync] Local data is out of sync. Applying merged data to local storage...');
      applyRemoteSettingsPayload(mergedPayload, lowerEmail);
      appliedRemote = true;
    }

    const updatedFilesList = [...files];
    const replaceFileMeta = (updatedMeta) => {
      if (!updatedMeta?.id) return;
      const idx = updatedFilesList.findIndex(f => f?.id === updatedMeta.id);
      if (idx >= 0) {
        updatedFilesList[idx] = { ...updatedFilesList[idx], ...updatedMeta };
      } else {
        updatedFilesList.push(updatedMeta);
      }
    };
    const removeFileMeta = (fileId) => {
      const idx = updatedFilesList.findIndex(f => f?.id === fileId);
      if (idx >= 0) updatedFilesList.splice(idx, 1);
      nextFilePayloads.delete(fileId);
    };

    const useSingleWriterDeviceFile =
      Boolean(SYNC_CONFIG.featureFlags?.singleWriterDeviceFiles) &&
      !options.forceBaseOnly &&
      Boolean(primaryBaseFile?.id) &&
      !mergedDuplicateFile;

    const uploadPayload = preparePayloadForUpload(mergedPayload, lowerEmail);
    const now = new Date().toISOString();

    if (remoteIsOutOfSync) {
      if (useSingleWriterDeviceFile) {
        // Single-Writer Principle: write only to this device's own file to eliminate Drive v3 concurrent PATCH races
        const myFileName = getDeviceFileName(getDeviceId());
        const existingOwnFile = deviceFiles.find(f => f?.name === myFileName);
        logger.info(`[Drive Sync] Writing single-writer device file ${myFileName}...`);
        const savedDevFile = existingOwnFile?.id
          ? await uploadSyncFileContent(accessToken, existingOwnFile.id, uploadPayload, now, options)
          : await createNamedSyncFileWithContent(accessToken, myFileName, uploadPayload, now, options);
        StorageRepository.getScopedStorage().setItem(timeKey, now);
        if (savedDevFile?.id) {
          const withName = { name: myFileName, ...savedDevFile };
          replaceFileMeta(withName);
          nextFilePayloads.set(savedDevFile.id, { revKey: getFileRevKey(withName), payload: uploadPayload });
        }
      } else {
        logger.info('[Drive Sync] Uploading merged state to base snapshot...');
        const savedBase = primaryBaseFile?.id
          ? await uploadSyncFileContent(accessToken, primaryBaseFile.id, uploadPayload, now, options)
          : await createNamedSyncFileWithContent(accessToken, SYNC_FILE_NAME, uploadPayload, now, options);
        StorageRepository.getScopedStorage().setItem(timeKey, now);
        if (savedBase?.id) {
          const withName = { name: SYNC_FILE_NAME, ...savedBase };
          replaceFileMeta(withName);
          nextFilePayloads.set(savedBase.id, { revKey: getFileRevKey(withName), payload: uploadPayload });
        }
      }
    } else {
      logger.info('[Drive Sync] Local and remote data are fully in sync.');
    }

    // Delete reconciled duplicate base files in parallel to restore the fast-path
    if (duplicateBaseIdsToDelete.length > 0 && !options.keepalive) {
      await Promise.all(
        duplicateBaseIdsToDelete.map(async (dupId) => {
          const deleted = await deleteSyncFile(accessToken, dupId);
          if (deleted) removeFileMeta(dupId);
        })
      );
    }

    // Periodic Compaction: compact device files back into backward-compatible `classroom_hub_sync_settings.json`
    const baseModifiedMs = primaryBaseFile?.modifiedTime ? Date.parse(primaryBaseFile.modifiedTime) : 0;
    const baseAgeMs = baseModifiedMs > 0 ? Date.now() - baseModifiedMs : Infinity;
    const compactionInterval = SYNC_CONFIG.compactionIntervalMs || 5 * 60 * 1000;
    const baseNeedsCompaction =
      primaryBaseFile?.id &&
      !options.keepalive &&
      !mergedDuplicateFile &&
      baseSerialized !== mergedSerialized &&
      (options.compact === true || (deviceFiles.length > 0 && baseAgeMs >= compactionInterval));

    if (baseNeedsCompaction) {
      logger.info('[Drive Sync] Compacting device states into base snapshot...');
      const compactedBase = await uploadSyncFileContent(accessToken, primaryBaseFile.id, uploadPayload, now, options);
      if (compactedBase?.id) {
        const withName = { name: SYNC_FILE_NAME, ...compactedBase };
        replaceFileMeta(withName);
        nextFilePayloads.set(compactedBase.id, { revKey: getFileRevKey(withName), payload: uploadPayload });
      }
      // Prune stale device files (>14 days old) in parallel
      const staleCutoff = Date.now() - (SYNC_CONFIG.staleDeviceFileRetentionMs || 14 * 24 * 60 * 60 * 1000);
      const myFileName = getDeviceFileName(getDeviceId());
      const staleFiles = deviceFiles.filter((devFile) => {
        if (!devFile?.id || devFile.name === myFileName) return false;
        const devModMs = devFile.modifiedTime ? Date.parse(devFile.modifiedTime) : 0;
        return devModMs > 0 && devModMs < staleCutoff;
      });
      if (staleFiles.length > 0) {
        await Promise.all(
          staleFiles.map(async (devFile) => {
            const deleted = await deleteSyncFile(accessToken, devFile.id);
            if (deleted) removeFileMeta(devFile.id);
          })
        );
      }
    }

    const nextSig = computeFilesSignature(updatedFilesList);
    if (nextSig) {
      driveSyncStateCache.set(lowerEmail, {
        filesSignature: nextSig,
        filePayloads: nextFilePayloads,
        serialized: mergedSerialized
      });
    } else {
      driveSyncStateCache.delete(lowerEmail);
    }

    return appliedRemote;
  } catch (err) {
    logger.error('[Drive Sync] Synchronization process failed:', err.message || err);
    throw err;
  }
}
