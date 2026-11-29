import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { syncManager } from '../../src/services/SyncManager';
import {
  syncSettingsWithDrive,
  clearDriveSyncCache,
  getLocalSettingsPayload,
  computePayloadChecksum
} from '../../src/services/driveSync';
import { StorageRepository } from '../../src/repositories/StorageRepository';
import { examRepository } from '../../src/repositories/examRepository';
import { STORAGE_CONFIG } from '../../src/config/storage';
import { httpClient } from '../../src/utils/httpClient';
import {
  setActiveEmail,
  setRememberMe,
  saveToken,
  setVerifiedTokenEmail,
  addCourseNote,
  updateCourseNote,
  deleteCourseNote,
  getCourseNotes,
  saveAssignments,
  updateAssignmentNotes,
  updateAssignmentDueDate,
  updateAssignmentStatus,
  getAssignments,
  saveHiddenCourses,
  getHiddenCourses,
  savePinnedItems,
  getPinnedItems,
  saveAlertSettings,
  getAlertSettings,
  saveResources,
  saveTopics,
  getDeletedIds
} from '../../src/utils/storage';
import { nextHlc, receiveHlc, compareHlc, resetHlcState, getDeviceId } from '../../src/utils/hlc';
import { exportAccountBackup, validateBackupBundle, importAccountBackup, getStorageUsageReport } from '../../src/utils/backupRestore';

const KEYS = STORAGE_CONFIG.keys;
const EMAIL = 'architect@email.kmutnb.ac.th';

/**
 * In-memory Google Drive appDataFolder mock supporting:
 * - files.list (base snapshot + ch_dev_*.json files)
 * - multipart POST (create file)
 * - media PATCH (update file + revision history tracking)
 * - alt=media GET (read head or specific revision)
 * - revisions.list GET
 * - DELETE (remove stale/duplicate files)
 */
function createMockDriveServer() {
  const files = new Map(); // id -> { id, name, modifiedTime, headRevisionId, version, content, revisions: [{ id, modifiedTime, content }] }
  let idCounter = 1;
  let revCounter = 1;

  const parseMultipart = (body) => {
    const parts = String(body || '')
      .split(/------ClassroomHubSyncBoundary(?:--)?(?:\r?\n)?/)
      .map(p => p.trim())
      .filter(Boolean);
    const extractPartBody = (part) => {
      const idx = part.search(/\r?\n\r?\n/);
      return idx >= 0 ? part.slice(idx).trim() : part.trim();
    };
    return {
      metadata: JSON.parse(extractPartBody(parts[0] || '') || '{}'),
      content: extractPartBody(parts[1] || '') || '{}'
    };
  };

  const handleRequest = async (url, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();

    // 1. files.list
    if (method === 'GET' && url.startsWith('https://www.googleapis.com/drive/v3/files?')) {
      const list = Array.from(files.values())
        .sort((a, b) => Date.parse(b.modifiedTime) - Date.parse(a.modifiedTime))
        .map(({ id, name, modifiedTime, headRevisionId, version }) => ({
          id, name, modifiedTime, headRevisionId, version
        }));
      return { files: list };
    }

    // 2. revisions.list
    const revListMatch = url.match(/\/drive\/v3\/files\/([^/?]+)\/revisions\?fields=/);
    if (method === 'GET' && revListMatch) {
      const f = files.get(revListMatch[1]);
      return {
        revisions: (f?.revisions || []).map(({ id, modifiedTime }) => ({ id, modifiedTime }))
      };
    }

    // 3. specific revision alt=media
    const revMediaMatch = url.match(/\/drive\/v3\/files\/([^/?]+)\/revisions\/([^/?]+)\?alt=media/);
    if (method === 'GET' && revMediaMatch) {
      const f = files.get(revMediaMatch[1]);
      const rev = f?.revisions?.find(r => r.id === revMediaMatch[2]);
      if (!rev) return null;
      return JSON.parse(rev.content);
    }

    // 4. file alt=media
    const mediaMatch = url.match(/\/drive\/v3\/files\/([^/?]+)\?alt=media/);
    if (method === 'GET' && mediaMatch) {
      const f = files.get(mediaMatch[1]);
      if (!f) return null;
      return JSON.parse(f.content);
    }

    // 5. multipart POST (create)
    if (method === 'POST' && url.includes('uploadType=multipart')) {
      const { metadata, content } = parseMultipart(options.body);
      const id = `file-${idCounter++}`;
      const revId = `rev-${revCounter++}`;
      const modifiedTime = new Date(Date.now() + revCounter * 1000).toISOString();
      const rec = {
        id,
        name: metadata.name,
        modifiedTime,
        headRevisionId: revId,
        version: '1',
        content,
        revisions: [{ id: revId, modifiedTime, content }]
      };
      files.set(id, rec);
      return { id, name: rec.name, modifiedTime, headRevisionId: revId, version: rec.version };
    }

    // 6. media PATCH (update)
    const patchMatch = url.match(/\/upload\/drive\/v3\/files\/([^/?]+)\?uploadType=media/);
    if (method === 'PATCH' && patchMatch) {
      const f = files.get(patchMatch[1]);
      if (!f) throw new Error(`File not found: ${patchMatch[1]}`);
      const revId = `rev-${revCounter++}`;
      const modifiedTime = new Date(Date.now() + revCounter * 1000).toISOString();
      f.content = options.body;
      f.modifiedTime = modifiedTime;
      f.headRevisionId = revId;
      f.version = String(Number(f.version || 1) + 1);
      f.revisions.push({ id: revId, modifiedTime, content: options.body });
      return { id: f.id, name: f.name, modifiedTime, headRevisionId: revId, version: f.version };
    }

    // 7. DELETE
    const delMatch = url.match(/\/drive\/v3\/files\/([^/?]+)$/);
    if (method === 'DELETE' && delMatch) {
      files.delete(delMatch[1]);
      return {};
    }

    throw new Error(`Unhandled mock Drive request: ${method} ${url}`);
  };

  return { files, handleRequest };
}

/**
 * Helper to snapshot and restore full localStorage between simulated devices.
 */
function snapshotStorage() {
  const snap = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k) snap[k] = localStorage.getItem(k);
  }
  return snap;
}

function restoreStorage(snap, deviceId) {
  localStorage.clear();
  Object.entries(snap || {}).forEach(([k, v]) => localStorage.setItem(k, v));
  StorageRepository.clearMemoryCache();
  clearDriveSyncCache();
  resetHlcState(deviceId);
}

describe('Storage & Sync Architecture Audit — Full Verification Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
    StorageRepository.clearMemoryCache();
    clearDriveSyncCache();
    syncManager.cancel();
    setRememberMe(true);
    setActiveEmail(EMAIL);
    saveToken('tok-audit', 3600);
    setVerifiedTokenEmail(EMAIL);
    resetHlcState('dev_laptop01');
  });

  afterEach(() => {
    vi.useRealTimers();
    syncManager.cancel();
  });

  describe('1. Multi-Device Convergence & Concurrent Single-Writer Device Files', () => {
    it('prevents Scenario A silent deletion & Scenario B concurrent PATCH lost update across Phone, Laptop, and Tablet', async () => {
      const drive = createMockDriveServer();
      vi.spyOn(httpClient, 'request').mockImplementation(drive.handleRequest);

      // Initial shared state created on Laptop
      resetHlcState('dev_laptop');
      addCourseNote({ id: 'note-1', courseId: 'c1', course: 'OS', title: 'Intro', content: 'v1' }, EMAIL);
      saveAssignments([
        { id: 'a1', title: 'Lab 1', status: 'todo', notes: '', dueDate: '2026-12-01', updatedAt: '2026-11-28T09:00:00.000Z' }
      ], EMAIL);
      saveHiddenCourses([], EMAIL);
      saveAlertSettings({ morningBriefingEnabled: true, quietHoursStart: '22:00' }, EMAIL);

      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      expect(drive.files.size).toBe(1); // initial classroom_hub_sync_settings.json

      const initialSnap = snapshotStorage();

      // Clone initial snapshot onto Phone & Tablet
      let laptopSnap = { ...initialSnap };
      let phoneSnap = { ...initialSnap };
      let tabletSnap = { ...initialSnap };

      // --- Concurrent offline/overlapping mutations on 3 devices ---
      // Phone: creates NEW note-2, hides course c_phone, updates assignment a1 notes, toggles morningBriefingEnabled = false
      restoreStorage(phoneSnap, 'dev_phone');
      addCourseNote({ id: 'note-2', courseId: 'c1', course: 'OS', title: 'Phone Summary', content: 'From Phone AI' }, EMAIL);
      saveHiddenCourses(['c_phone'], EMAIL);
      updateAssignmentNotes('a1', 'Phone study note', EMAIL);
      saveAlertSettings({ ...getAlertSettings(EMAIL), morningBriefingEnabled: false }, EMAIL);
      phoneSnap = snapshotStorage();

      // Laptop: edits note-1 AFTER Phone (localIsNewer = true!), hides course c_laptop, edits a1 dueDate, updates quietHoursStart
      restoreStorage(laptopSnap, 'dev_laptop');
      updateCourseNote('note-1', { content: 'v2 from Laptop' }, EMAIL);
      saveHiddenCourses(['c_laptop'], EMAIL);
      updateAssignmentDueDate('a1', '2026-12-05', EMAIL);
      saveAlertSettings({ ...getAlertSettings(EMAIL), quietHoursStart: '23:30' }, EMAIL);
      laptopSnap = snapshotStorage();

      // Tablet: marks a1 status = 'done' and pins 'a1'
      restoreStorage(tabletSnap, 'dev_tablet');
      updateAssignmentStatus('a1', 'done', EMAIL);
      savePinnedItems(['a1'], EMAIL);
      tabletSnap = snapshotStorage();

      // --- All 3 devices push to Drive (each writes ONLY its own ch_dev_<id>.json: zero contention!) ---
      restoreStorage(phoneSnap, 'dev_phone');
      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      phoneSnap = snapshotStorage();

      restoreStorage(laptopSnap, 'dev_laptop');
      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      laptopSnap = snapshotStorage();

      restoreStorage(tabletSnap, 'dev_tablet');
      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      tabletSnap = snapshotStorage();

      // Verify Single-Writer device files were created alongside base snapshot
      const fileNames = Array.from(drive.files.values()).map(f => f.name).sort();
      expect(fileNames).toContain('classroom_hub_sync_settings.json');
      expect(fileNames).toContain('ch_dev_dev_phone.json');
      expect(fileNames).toContain('ch_dev_dev_laptop.json');
      expect(fileNames).toContain('ch_dev_dev_tablet.json');

      // --- Second sync round + compaction: all 3 devices converge to identical state ---
      restoreStorage(phoneSnap, 'dev_phone');
      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager), { compact: true });
      phoneSnap = snapshotStorage();

      restoreStorage(laptopSnap, 'dev_laptop');
      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      laptopSnap = snapshotStorage();

      restoreStorage(tabletSnap, 'dev_tablet');
      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      tabletSnap = snapshotStorage();

      // Assert ALL 3 devices preserved EVERY concurrent edit with zero loss!
      for (const [label, snap] of [['Phone', phoneSnap], ['Laptop', laptopSnap], ['Tablet', tabletSnap]]) {
        restoreStorage(snap, `dev_check_${label}`);
        const notes = getCourseNotes(EMAIL);
        expect(notes.map(n => n.id).sort(), `${label} notes`).toEqual(['note-1', 'note-2']);
        expect(notes.find(n => n.id === 'note-1')?.content).toBe('v2 from Laptop');
        expect(notes.find(n => n.id === 'note-2')?.content).toBe('From Phone AI');

        const a1 = getAssignments(EMAIL).find(a => a.id === 'a1');
        expect(a1.notes, `${label} notes field`).toBe('Phone study note');
        expect(a1.dueDate, `${label} dueDate field`).toBe('2026-12-05');
        expect(a1.status, `${label} status field`).toBe('done');

        expect(getHiddenCourses(EMAIL).sort(), `${label} hiddenCourses`).toEqual(['c_laptop', 'c_phone']);
        expect(getPinnedItems(EMAIL), `${label} pinnedItems`).toEqual(['a1']);

        const alerts = getAlertSettings(EMAIL);
        expect(alerts.morningBriefingEnabled, `${label} morningBriefing`).toBe(false);
        expect(alerts.quietHoursStart, `${label} quietHoursStart`).toBe('23:30');
      }
    });

    it('excludes regenerable resources and topics caches from Drive sync payloads', () => {
      saveResources([{ id: 'r1', title: 'Big Slide Deck', courseId: 'c1', type: 'material' }], EMAIL);
      saveTopics([{ id: 't1', courseId: 'c1', name: 'Week 1' }], EMAIL);
      addCourseNote({ id: 'n1', title: 'Keep Me', content: 'Small durable note' }, EMAIL);

      const outbound = getLocalSettingsPayload(EMAIL);
      expect(outbound[`${KEYS.resources}_${EMAIL}`]).toBeUndefined();
      expect(outbound[`${KEYS.topics}_${EMAIL}`]).toBeUndefined();
      expect(outbound[`${KEYS.courseNotes}_${EMAIL}`]).toBeDefined();
    });
  });

  describe('2. Clock Skew & 180-Day Tombstone Resurrection Prevention', () => {
    it('propagates delete cleanly even when deleting device wall clock lags 10 minutes behind peer', () => {
      const baseNow = Date.now();
      const aheadClock = baseNow + 10 * 60 * 1000; // Device B is +10 min ahead

      // Device B creates note with +10 min clock
      resetHlcState('dev_B');
      const bHlc = nextHlc(aheadClock, 'dev_B');
      const remoteNote = { id: 'note-skew', title: 'Created on B', updatedAt: new Date(aheadClock).toISOString(), updatedHlc: bHlc };

      // Device A (lagging wall clock = baseNow) syncs and receives B's HLC
      resetHlcState('dev_A');
      receiveHlc(bHlc, baseNow);

      // Device A now deletes note-skew using its lagging physical clock — HLC guarantees strictly greater causal clock!
      const deleteHlc = nextHlc(baseNow, 'dev_A');
      expect(compareHlc(deleteHlc, bHlc)).toBe(1);

      const tombMap = new Map([['note-skew', deleteHlc]]);
      const merged = syncManager.mergeEntitiesById([], [remoteNote], false, tombMap);
      expect(merged).toEqual([]);
    });

    it('retains deletion tombstones for 120+ days (180-day window) so long-offline devices do not resurrect deleted notes', () => {
      const daysAgo120 = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();
      const daysAgo150 = new Date(Date.now() - 150 * 24 * 60 * 60 * 1000).toISOString();

      const mergedTombs = syncManager.mergeDeletedIds(
        [{ entityType: 'courseNotes', id: 'old-deleted', deletedAt: daysAgo120 }],
        []
      );
      expect(mergedTombs).toHaveLength(1);

      const tombMap = new Map([['old-deleted', daysAgo120]]);
      const resurrectedCheck = syncManager.mergeEntitiesById(
        [],
        [{ id: 'old-deleted', title: 'Stale Offline Note', updatedAt: daysAgo150 }],
        false,
        tombMap
      );
      expect(resurrectedCheck).toEqual([]);
    });

    it('records tombstones on deleteCourseNote and keeps them when merging', () => {
      addCourseNote({ id: 'note-del-1', title: 'Temp', content: 'bye' }, EMAIL);
      deleteCourseNote('note-del-1', EMAIL);
      const tombs = getDeletedIds(EMAIL);
      expect(tombs.some(t => t.entityType === 'courseNotes' && t.id === 'note-del-1' && t.deletedHlc)).toBe(true);
    });
  });

  describe('3. Offline Outbox, Auto-Flush on Online & Mid-Flight Protection', () => {
    it('queues durable edits into scoped persistent outbox when offline or tokenless and flushes automatically on online event', async () => {
      const drive = createMockDriveServer();
      vi.spyOn(httpClient, 'request').mockImplementation(drive.handleRequest);

      // Simulate offline mode with no active token
      const originalOnLine = navigator.onLine;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      try {
        addCourseNote({ id: 'offline-n1', title: 'Offline Note', content: 'Written on BTS train' }, EMAIL);
        syncManager.queueSync(null, EMAIL);

        expect(syncManager.isDirty(EMAIL)).toBe(true);
        expect(syncManager.getPendingCount(EMAIL)).toBeGreaterThan(0);
        expect(drive.files.size).toBe(0);

        // Network returns + token valid -> online event triggers automatic outbox flush
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
        window.dispatchEvent(new Event('online'));

        await vi.waitFor(() => {
          expect(syncManager.isDirty(EMAIL)).toBe(false);
        });
        expect(drive.files.size).toBe(1);
      } finally {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
      }
    });

    it('preserves mid-flight local edits written while an async Drive download is still in progress', async () => {
      const drive = createMockDriveServer();
      // Seed Drive with initial note-1
      addCourseNote({ id: 'note-1', title: 'Base', content: 'v1' }, EMAIL);
      vi.spyOn(httpClient, 'request').mockImplementation(drive.handleRequest);
      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      clearDriveSyncCache();

      // Intercept download so a mid-flight edit happens while download is in-flight
      let injected = false;
      vi.spyOn(httpClient, 'request').mockImplementation(async (url, opts) => {
        const res = await drive.handleRequest(url, opts);
        if (!injected && url.includes('alt=media')) {
          injected = true;
          // Tab 2 writes a new note right while Tab 1's async download completes!
          addCourseNote({ id: 'note-midflight', title: 'Tab 2 Edit', content: 'Must not be clobbered' }, EMAIL);
        }
        return res;
      });

      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      const notes = getCourseNotes(EMAIL);
      expect(notes.map(n => n.id).sort()).toEqual(['note-1', 'note-midflight']);
    });

    it('does not mutate storage or bump timestamps when examRepository.getCachedExams reads expired TTL', () => {
      const expiredTime = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const examKey = `${KEYS.exams}_${EMAIL}`;
      const rawBefore = JSON.stringify({
        version: 2,
        timestamp: expiredTime,
        data: {
          exams: [{ id: 'sci-1', courseCode: 'CS101', date: '2026-12-10', time: '09:00', room: '78-618', seat: 'A1' }],
          manualExams: [{ id: 'man-1', courseCode: 'CS202', isManual: true, date: '2026-12-12', time: '13:00', room: '81-301', seat: '-' }],
          unlisted: { pdfLink: 'https://example.com/list.pdf', formLink: '' }
        }
      });
      localStorage.setItem(examKey, rawBefore);
      StorageRepository.clearMemoryCache();

      const res = examRepository.getCachedExams(EMAIL);
      expect(res.success).toBe(true);
      expect(res.data.exams).toEqual([]);
      expect(res.data.manualExams).toHaveLength(1);
      // Underlying storage record MUST remain completely untouched (zero write-on-read!)
      expect(localStorage.getItem(examKey)).toBe(rawBefore);
    });
  });

  describe('4. Corruption Protection, Drive Revisions Recovery & Schema Downgrade Guard', () => {
    it('recovers automatically from a prior Google Drive revision when head JSON is corrupted instead of overwriting Drive', async () => {
      const drive = createMockDriveServer();
      vi.spyOn(httpClient, 'request').mockImplementation(drive.handleRequest);

      // Push valid rev-1 to Drive
      addCourseNote({ id: 'important-note', title: 'Exam Cheat Sheet', content: 'Critical formulas' }, EMAIL);
      await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));

      // Corrupt head revision on Drive (truncated JSON) while rev-1 remains valid in history
      const baseFile = Array.from(drive.files.values())[0];
      baseFile.content = '{"version":2,"payload":{"broken":';
      baseFile.headRevisionId = 'rev-corrupt-head';
      baseFile.modifiedTime = new Date(Date.now() + 60000).toISOString();
      baseFile.revisions.push({ id: 'rev-corrupt-head', modifiedTime: baseFile.modifiedTime, content: baseFile.content });

      // Simulate fresh device with empty local storage
      localStorage.clear();
      StorageRepository.clearMemoryCache();
      clearDriveSyncCache();
      setActiveEmail(EMAIL);

      const alerts = [];
      const onAlert = (e) => alerts.push(e.detail);
      window.addEventListener('classroom_hub_sync_alert', onAlert);
      try {
        await syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager));
      } finally {
        window.removeEventListener('classroom_hub_sync_alert', onAlert);
      }

      // Recovered the important note from Drive rev-1!
      expect(getCourseNotes(EMAIL).map(n => n.id)).toEqual(['important-note']);
      expect(alerts.some(a => a.type === 'recovered_revision')).toBe(true);
    });

    it('NEVER overwrites Drive when head is corrupted (or checksum mismatched) and no valid revision exists', async () => {
      const drive = createMockDriveServer();
      const baseId = 'file-corrupt';
      const tamperedPayload = { [`${KEYS.courseNotes}_${EMAIL}`]: JSON.stringify({ version: 2, timestamp: '2026-11-29T00:00:00Z', data: [] }) };
      drive.files.set(baseId, {
        id: baseId,
        name: 'classroom_hub_sync_settings.json',
        modifiedTime: '2026-11-29T10:00:00.000Z',
        headRevisionId: 'rev-1',
        version: '1',
        content: JSON.stringify({
          version: 2,
          minReaderVersion: 2,
          checksum: 'fnv1a64:deadbeefdeadbeef', // intentionally wrong checksum!
          payload: tamperedPayload
        }),
        revisions: [{ id: 'rev-1', modifiedTime: '2026-11-29T10:00:00.000Z', content: 'corrupt' }]
      });

      const reqSpy = vi.spyOn(httpClient, 'request').mockImplementation(drive.handleRequest);

      await expect(
        syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager))
      ).rejects.toMatchObject({ code: 'DRIVE_CORRUPTED_JSON' });

      // Verify ZERO PATCH or POST calls were issued to overwrite Drive!
      const writeCalls = reqSpy.mock.calls.filter(([, opts]) => opts?.method === 'PATCH' || opts?.method === 'POST');
      expect(writeCalls).toHaveLength(0);
    });

    it('aborts cleanly without overwriting Drive when remote minReaderVersion exceeds local schemaVersion', async () => {
      const drive = createMockDriveServer();
      drive.files.set('file-v99', {
        id: 'file-v99',
        name: 'classroom_hub_sync_settings.json',
        modifiedTime: '2026-11-29T10:00:00.000Z',
        headRevisionId: 'rev-v99',
        version: '1',
        content: JSON.stringify({
          version: 99,
          minReaderVersion: 99,
          payload: {}
        }),
        revisions: []
      });

      const reqSpy = vi.spyOn(httpClient, 'request').mockImplementation(drive.handleRequest);

      await expect(
        syncSettingsWithDrive('tok-audit', EMAIL, syncManager.mergePayloads.bind(syncManager))
      ).rejects.toMatchObject({ code: 'SCHEMA_TOO_NEW', requiredVersion: 99 });

      const writeCalls = reqSpy.mock.calls.filter(([, opts]) => opts?.method === 'PATCH' || opts?.method === 'POST');
      expect(writeCalls).toHaveLength(0);
    });
  });

  describe('5. Public PC Mode (Remember Me = false) Hygiene & JSON Backup/Restore', () => {
    it('leaves ZERO account-identifying keys in localStorage when Remember Me is disabled', () => {
      localStorage.clear();
      sessionStorage.clear();
      setRememberMe(false);
      setActiveEmail(EMAIL);

      addCourseNote({ id: 'pub-n1', title: 'Private Note', content: 'Secret' }, EMAIL);
      saveHiddenCourses(['c-secret'], EMAIL);
      syncManager.markDirty(EMAIL, 'courseNotes');
      getDeviceId();

      // Verify all user data landed strictly in sessionStorage
      expect(sessionStorage.getItem(`${KEYS.courseNotes}_${EMAIL}`)).toBeTruthy();
      expect(sessionStorage.getItem(`classroom_hub_drive_dirty_${EMAIL}`)).toBeTruthy();
      expect(sessionStorage.getItem(`classroom_hub_sync_outbox_${EMAIL}`)).toBeTruthy();
      expect(sessionStorage.getItem('classroom_hub_device_id')).toBeTruthy();

      // Verify ZERO account/email/device keys touched localStorage
      const lsKeys = [];
      for (let i = 0; i < localStorage.length; i++) {
        lsKeys.push(localStorage.key(i));
      }
      expect(lsKeys.filter(k => k.includes(EMAIL) || k.includes('dirty') || k.includes('outbox') || k.includes('device_id'))).toEqual([]);

      const report = getStorageUsageReport(EMAIL);
      expect(report.storageType).toBe('sessionStorage');
      expect(report.totalBytes).toBeGreaterThan(0);
    });

    it('exports verifiable JSON backups, rejects tampered checksums, and safely merges on restore', () => {
      addCourseNote({ id: 'bk-1', title: 'Backup Note', content: 'Saved safely' }, EMAIL);
      saveHiddenCourses(['c-backup'], EMAIL);

      const { json, bundle } = exportAccountBackup(EMAIL);
      expect(bundle.checksum).toBe(computePayloadChecksum(bundle.payload));
      expect(validateBackupBundle(json).ok).toBe(true);

      // Tampering with JSON content fails checksum verification
      const tampered = json.replace('Saved safely', 'Hacked content');
      const tamperedCheck = validateBackupBundle(tampered);
      expect(tamperedCheck.ok).toBe(false);
      expect(tamperedCheck.error).toContain('checksum');

      // Clear local data and add a brand-new local note before restoring in merge mode
      localStorage.clear();
      StorageRepository.clearMemoryCache();
      setActiveEmail(EMAIL);
      addCourseNote({ id: 'local-new', title: 'New Local Note', content: 'Keep me too' }, EMAIL);

      const restored = importAccountBackup(json, EMAIL, { mode: 'merge' });
      expect(restored.ok).toBe(true);

      // Both the restored backup note AND the new local note survive!
      const notesAfter = getCourseNotes(EMAIL);
      expect(notesAfter.map(n => n.id).sort()).toEqual(['bk-1', 'local-new']);
      expect(getHiddenCourses(EMAIL)).toContain('c-backup');
    });
  });
});
