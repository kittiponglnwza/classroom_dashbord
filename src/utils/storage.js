import { initialAssignments, initialCourses, defaultProfile } from '../data/mockData';
import { StorageRepository } from '../repositories/StorageRepository';
import { STORAGE_CONFIG } from '../config/storage';
import { DEFAULT_CURRICULUM_CATEGORIES } from './academicUtils';
import { migrateAlertSettings } from '../services/notifications/notificationSchema';
import { nextHlc, hlcTimestampMs, compareHlc } from './hlc';

const KEYS = STORAGE_CONFIG.keys;

/* Token Handling via Secure Session Storage */
// SECURITY NOTE: As a pure Single Page Application using Google's implicit OAuth flow 
// without a backend server, we must store tokens in client-side storage (sessionStorage). 
// Using HttpOnly cookies would be more secure but requires a backend architecture.
// Session policy: the access token lives only for the browser session (sessionStorage) and
// never beyond Google's `expires_in`. Expired tokens are treated as absent so a refresh after
// expiry never restores a dead session as "logged in".
const TOKEN_EXPIRY_SKEW_MS = 60 * 1000;
const TOKEN_EXPIRY_KEY = `${KEYS.accessToken}_expires_at`;
const TOKEN_VERIFIED_EMAIL_KEY = `${KEYS.accessToken}_verified_email`;

const GLOBAL_DEVICE_KEYS = new Set([
  'classroom_hub_remember_me',
  'classroom_hub_cookie_consent',
  'classroom_hub_language',
  'classroom_hub_exam_layout',
  'classroom_hub_dashboard_view',
  'classroom_hub_home_assignment_view',
  'classroom_hub_home_announcement_view',
  'classroom_hub_courses_view',
  'classroom_hub_schema_version'
]);

export const saveToken = (token, expiresInSeconds) => {
  if (token) {
    sessionStorage.setItem(KEYS.accessToken, token);
    const seconds = Number(expiresInSeconds);
    if (Number.isFinite(seconds) && seconds > 0) {
      sessionStorage.setItem(TOKEN_EXPIRY_KEY, String(Date.now() + seconds * 1000));
    } else {
      sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
    }
  }
};

export const getVerifiedTokenEmail = () => {
  if (typeof sessionStorage === 'undefined') return '';
  const raw = sessionStorage.getItem(TOKEN_VERIFIED_EMAIL_KEY);
  return raw ? raw.toLowerCase().trim() : '';
};

export const setVerifiedTokenEmail = (email) => {
  if (typeof sessionStorage === 'undefined') return;
  const clean = String(email || '').toLowerCase().trim();
  if (clean) {
    sessionStorage.setItem(TOKEN_VERIFIED_EMAIL_KEY, clean);
  } else {
    sessionStorage.removeItem(TOKEN_VERIFIED_EMAIL_KEY);
  }
};

export const getTokenExpiry = () => {
  const raw = sessionStorage.getItem(TOKEN_EXPIRY_KEY);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

export const getToken = () => {
  const token = sessionStorage.getItem(KEYS.accessToken);
  if (!token) return null;
  const expiresAt = getTokenExpiry();
  if (expiresAt !== null && Date.now() >= expiresAt - TOKEN_EXPIRY_SKEW_MS) {
    sessionStorage.removeItem(KEYS.accessToken);
    sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
    sessionStorage.removeItem(TOKEN_VERIFIED_EMAIL_KEY);
    return null;
  }
  return token;
};

export const clearToken = () => {
  sessionStorage.removeItem(KEYS.accessToken);
  sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
  sessionStorage.removeItem(TOKEN_VERIFIED_EMAIL_KEY);
};

/**
 * Purges all user-scoped Classroom Hub caches from localStorage while preserving
 * non-PII device-level UI preferences (cookie consent, language, remember-me toggle).
 * Used on shared devices when Remember Me is disabled and no active session exists.
 */
export const purgeAllLocalAccountCaches = () => {
  if (typeof localStorage === 'undefined') return;
  const keysToDelete = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('classroom_hub_') && !GLOBAL_DEVICE_KEYS.has(k)) {
      keysToDelete.push(k);
    }
  }
  keysToDelete.forEach((k) => localStorage.removeItem(k));
  StorageRepository.clearMemoryCache();
};

/* Active User Email & Remember Me configuration */
const REMEMBER_ME_KEY = 'classroom_hub_remember_me';

export const getRememberMe = () => {
  const raw = localStorage.getItem(REMEMBER_ME_KEY);
  return raw === null ? true : raw === 'true';
};

export const setRememberMe = (remember) => {
  const enabled = Boolean(remember);
  localStorage.setItem(REMEMBER_ME_KEY, String(enabled));
  const current = getActiveEmail();
  if (!current) return;
  if (enabled) {
    localStorage.setItem(KEYS.activeEmail, current);
    sessionStorage.removeItem(KEYS.activeEmail);
  } else {
    sessionStorage.setItem(KEYS.activeEmail, current);
    localStorage.removeItem(KEYS.activeEmail);
  }
};

export const getActiveEmail = () => {
  const email = localStorage.getItem(KEYS.activeEmail) || sessionStorage.getItem(KEYS.activeEmail);
  return email ? email.toLowerCase().trim() : '';
};

export const setActiveEmail = (email) => {
  if (email) {
    const clean = email.toLowerCase().trim();
    if (getRememberMe()) {
      localStorage.setItem(KEYS.activeEmail, clean);
      sessionStorage.removeItem(KEYS.activeEmail);
    } else {
      sessionStorage.setItem(KEYS.activeEmail, clean);
      localStorage.removeItem(KEYS.activeEmail);
    }
  } else {
    localStorage.removeItem(KEYS.activeEmail);
    sessionStorage.removeItem(KEYS.activeEmail);
  }
};

/* Caching Last Sync timestamps */
export const setLastSync = (time, email) => {
  StorageRepository.set(KEYS.lastSync, time, email);
};

export const getLastSync = (email) => {
  // Pass forceIgnoreTTL = true because lastSync is a timestamp metadata, not an expiring cache
  return StorageRepository.get(KEYS.lastSync, email, true);
};

const DELETED_IDS_KEY = 'classroom_hub_deleted_ids';
const PREF_HLC_KEY = 'classroom_hub_pref_hlc';
const TOMBSTONE_RETENTION_MS = 180 * 24 * 60 * 60 * 1000; // 180 days (covers full semester + breaks)
const MAX_TOMBSTONES = 2000;

export const getDeletedIds = (email) => {
  if (!email) return [];
  const stored = StorageRepository.get(DELETED_IDS_KEY, email, true);
  return Array.isArray(stored) ? stored : [];
};

export const recordDeletedId = (entityType, id, email) => {
  if (!email || !id || !entityType) return;
  const current = getDeletedIds(email);
  const cutoff = Date.now() - TOMBSTONE_RETENTION_MS;
  const filtered = current.filter(entry => {
    if (!entry || !entry.id || !entry.entityType) return false;
    const t = hlcTimestampMs(entry.deletedHlc || entry.deletedAt || 0);
    if (!Number.isFinite(t) || t < cutoff) return false;
    return !(entry.entityType === entityType && String(entry.id) === String(id));
  });
  filtered.push({
    entityType,
    id: String(id),
    deletedAt: new Date().toISOString(),
    deletedHlc: nextHlc()
  });
  filtered.sort((a, b) => compareHlc(a.deletedHlc || a.deletedAt, b.deletedHlc || b.deletedAt));
  StorageRepository.set(DELETED_IDS_KEY, filtered.slice(-MAX_TOMBSTONES), email);
};

export const getPrefHlc = (email) => {
  if (!email) return { hiddenCourses: {}, pinnedItems: {} };
  const stored = StorageRepository.get(PREF_HLC_KEY, email, true);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return { hiddenCourses: {}, pinnedItems: {} };
  }
  return {
    hiddenCourses: stored.hiddenCourses && typeof stored.hiddenCourses === 'object' ? stored.hiddenCourses : {},
    pinnedItems: stored.pinnedItems && typeof stored.pinnedItems === 'object' ? stored.pinnedItems : {}
  };
};

const updatePrefHlcSet = (bucket, prevIds, nextIds, email) => {
  if (!email) return;
  const currentMap = getPrefHlc(email);
  const bucketMap = { ...(currentMap[bucket] || {}) };
  const prevSet = new Set((Array.isArray(prevIds) ? prevIds : []).map(String));
  const nextSet = new Set((Array.isArray(nextIds) ? nextIds : []).map(String));
  const hlc = nextHlc();

  nextSet.forEach((id) => {
    if (!prevSet.has(id) || !bucketMap[id] || bucketMap[id].active !== true) {
      bucketMap[id] = { active: true, hlc };
    }
  });
  prevSet.forEach((id) => {
    if (!nextSet.has(id)) {
      bucketMap[id] = { active: false, hlc };
    }
  });

  StorageRepository.set(PREF_HLC_KEY, {
    ...currentMap,
    [bucket]: bucketMap
  }, email);
};

const stampFieldHlcs = (prevObj, nextObj) => {
  const prev = prevObj && typeof prevObj === 'object' ? prevObj : {};
  const next = nextObj && typeof nextObj === 'object' ? nextObj : {};
  const prevFieldHlc = prev._fieldHlc && typeof prev._fieldHlc === 'object' ? prev._fieldHlc : {};
  const nextFieldHlc = {
    ...prevFieldHlc,
    ...(next._fieldHlc && typeof next._fieldHlc === 'object' ? next._fieldHlc : {})
  };
  let hlc = '';
  const ensureHlc = () => {
    if (!hlc) hlc = nextHlc();
    return hlc;
  };
  Object.keys(next).forEach((k) => {
    if (k === '_fieldHlc' || k === 'updatedAt' || k === 'updatedHlc') return;
    const prevVal = prev[k];
    const nextVal = next[k];
    const changed = JSON.stringify(prevVal) !== JSON.stringify(nextVal);
    if (changed || !nextFieldHlc[k]) {
      nextFieldHlc[k] = ensureHlc();
    }
  });
  return {
    ...next,
    _fieldHlc: nextFieldHlc
  };
};

/* Scoped Assignments fetching */
export const getAssignments = (email) => {
  // Pass forceIgnoreTTL = true for local rendering if required, or false for cache logic.
  // Assignments list is managed by SyncManager/ClassroomService. Here we load what is currently stored.
  const stored = StorageRepository.get(KEYS.assignments, email, true);
  if (!stored) {
    const active = email || getActiveEmail();
    if (!active) {
      return initialAssignments;
    }
    return [];
  }
  return stored;
};

export const saveAssignments = (assignments, email) => {
  StorageRepository.set(KEYS.assignments, assignments, email);
};

/* 
 * Sync Classroom data to local cache preserving local user overrides (Notes and custom states)
 */
export const syncClassroomAssignments = (apiAssignments, email) => {
  const localAssignments = getAssignments(email);
  const nowIso = new Date().toISOString();

  const mockIds = ['assign-1', 'assign-2', 'assign-3', 'assign-4', 'assign-5', 'assign-6', 'assign-7'];
  const localManualTasks = localAssignments.filter(la =>
    String(la.id).startsWith('assign-') && !mockIds.includes(la.id)
  );
  const seenIds = new Set(localManualTasks.map(la => String(la.id)));

  const uniqueApiAssignments = [];
  for (const apiAssign of apiAssignments) {
    const key = String(apiAssign?.id ?? '');
    if (!key || seenIds.has(key)) continue;
    seenIds.add(key);
    uniqueApiAssignments.push(apiAssign);
  }

  const merged = uniqueApiAssignments.map(apiAssign => {
    const localAssign = localAssignments.find(la => String(la.id) === String(apiAssign.id));

    // Merge logic: preserve notes, status, custom dueDate, and cached submission on partial failure
    if (localAssign) {
      const apiStatus = apiAssign.status;
      // Preserve local status & cached submission if submissions fetch failed (apiStatus === null)
      const submissionsFetchFailed = apiStatus === null;
      const resolvedStatus = apiStatus === 'done'
        ? 'done'
        : (localAssign.status || apiStatus || 'todo');
      const hasApiSubmission = Object.prototype.hasOwnProperty.call(apiAssign, 'submission');
      const hasLocalSubmission = Object.prototype.hasOwnProperty.call(localAssign, 'submission');
      const submissionFields = submissionsFetchFailed
        ? {
            ...(hasLocalSubmission ? { submission: localAssign.submission } : {}),
            ...(localAssign.submissionState !== undefined ? { submissionState: localAssign.submissionState } : {})
          }
        : {
            ...(hasApiSubmission
              ? { submission: apiAssign.submission }
              : (hasLocalSubmission ? { submission: localAssign.submission } : {})),
            ...(apiAssign.submissionState !== undefined
              ? { submissionState: apiAssign.submissionState }
              : (localAssign.submissionState !== undefined ? { submissionState: localAssign.submissionState } : {}))
          };
      return {
        ...apiAssign,
        ...submissionFields,
        dueDate: localAssign.customDueDate ? localAssign.dueDate : apiAssign.dueDate,
        customDueDate: Boolean(localAssign.customDueDate),
        dueDateUpdatedAt: localAssign.dueDateUpdatedAt || undefined,
        dueDateHlc: localAssign.dueDateHlc || undefined,
        notes: localAssign.notes || '',
        notesUpdatedAt: localAssign.notesUpdatedAt || undefined,
        notesHlc: localAssign.notesHlc || undefined,
        status: resolvedStatus,
        statusUpdatedAt: localAssign.statusUpdatedAt || undefined,
        statusHlc: localAssign.statusHlc || undefined,
        updatedAt: localAssign.updatedAt || nowIso,
        updatedHlc: localAssign.updatedHlc || undefined
      };
    }
    return {
      ...apiAssign,
      status: apiAssign.status || 'todo',
      notes: '',
      updatedAt: apiAssign.updatedAt || nowIso
    };
  });

  const finalAssignments = [...localManualTasks, ...merged];
  saveAssignments(finalAssignments, email);
  return finalAssignments;
};

export const updateAssignmentStatus = (id, status, email) => {
  const assignments = getAssignments(email);
  const nowIso = new Date().toISOString();
  const hlc = nextHlc();
  const updated = assignments.map(a =>
    String(a.id) === String(id)
      ? { ...a, status, updatedAt: nowIso, statusUpdatedAt: nowIso, updatedHlc: hlc, statusHlc: hlc }
      : a
  );
  saveAssignments(updated, email);
  return updated;
};

export const updateAssignmentDueDate = (id, dueDate, email) => {
  const assignments = getAssignments(email);
  const nowIso = new Date().toISOString();
  const hlc = nextHlc();
  const updated = assignments.map(a =>
    String(a.id) === String(id)
      ? {
          ...a,
          dueDate,
          customDueDate: Boolean(dueDate),
          updatedAt: nowIso,
          dueDateUpdatedAt: nowIso,
          updatedHlc: hlc,
          dueDateHlc: hlc
        }
      : a
  );
  saveAssignments(updated, email);
  return updated;
};

export const updateAssignmentNotes = (id, notes, email) => {
  const assignments = getAssignments(email);
  const nowIso = new Date().toISOString();
  const hlc = nextHlc();
  const updated = assignments.map(a =>
    String(a.id) === String(id)
      ? {
          ...a,
          notes,
          updatedAt: nowIso,
          notesUpdatedAt: nowIso,
          updatedHlc: hlc,
          notesHlc: hlc
        }
      : a
  );
  saveAssignments(updated, email);
  return updated;
};

export const addAssignment = (assignment, email) => {
  const assignments = getAssignments(email);
  const nowIso = new Date().toISOString();
  const hlc = nextHlc();
  const newAssignment = {
    id: `assign-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    updatedAt: nowIso,
    statusUpdatedAt: nowIso,
    updatedHlc: hlc,
    statusHlc: hlc,
    ...assignment
  };
  const updated = [newAssignment, ...assignments];
  saveAssignments(updated, email);
  return updated;
};

export const deleteAssignment = (id, email) => {
  const assignments = getAssignments(email);
  const updated = assignments.filter(a => String(a.id) !== String(id));
  saveAssignments(updated, email);
  if (email) {
    recordDeletedId('assignments', id, email);
  }
  return updated;
};

export const getCourses = (email) => {
  const stored = StorageRepository.get(KEYS.courses, email, true);
  if (!stored) {
    const active = email || getActiveEmail();
    if (!active) {
      return initialCourses;
    }
    return [];
  }
  return stored;
};

export const saveCourses = (courses, email) => {
  StorageRepository.set(KEYS.courses, courses, email);
};

export const getProfile = (email) => {
  const stored = StorageRepository.get(KEYS.profile, email, true);
  if (!stored) {
    const active = email || getActiveEmail();
    if (!active) {
      return defaultProfile;
    }
    return {};
  }
  return stored;
};

export const saveProfile = (profile, email) => {
  const userEmail = email || profile.email || getActiveEmail();
  const prev = userEmail ? StorageRepository.get(KEYS.profile, userEmail, true) : null;
  const stamped = userEmail ? stampFieldHlcs(prev, profile) : profile;
  StorageRepository.set(KEYS.profile, stamped, userEmail);
};

/* Schedule Helpers */
export const getSchedule = (email) => {
  const stored = StorageRepository.get(KEYS.schedule, email, true);
  return stored || [];
};

export const saveSchedule = (schedule, email) => {
  if (email) {
    const prev = StorageRepository.get(KEYS.schedule, email, true) || [];
    const nextIds = new Set((Array.isArray(schedule) ? schedule : []).map(item => String(item?.id)));
    if (Array.isArray(prev)) {
      prev.forEach(item => {
        if (item?.id && !nextIds.has(String(item.id))) {
          recordDeletedId('schedule', item.id, email);
        }
      });
    }
  }
  StorageRepository.set(KEYS.schedule, schedule, email);
};

export const getResources = (email) => {
  const stored = StorageRepository.get(KEYS.resources, email, true);
  return stored || [];
};

export const saveResources = (resources, email) => {
  StorageRepository.set(KEYS.resources, resources, email);
};

export const getTopics = (email) => {
  const stored = StorageRepository.get(KEYS.topics, email, true);
  return stored || [];
};

export const saveTopics = (topics, email) => {
  StorageRepository.set(KEYS.topics, topics, email);
};

/* Academic & Graduation Data Helpers (Grades, Enrolled Courses, Curriculum Criteria) */
export const createDefaultAcademicData = () => ({
  semesters: [],
  enrolledCourses: [],
  curriculum: DEFAULT_CURRICULUM_CATEGORIES.map((c) => ({ ...c })),
  minGpax: 2.0,
  courseCategoryMap: {},
  privacyBlur: false,
  lastImportedAt: null,
  updatedAt: null
});

const sanitizeEnrolledCourseCredits = (course) => {
  if (!course || typeof course !== 'object') return course;
  const rawCr = Number(course.credits);
  if (Number.isFinite(rawCr) && rawCr >= 0 && rawCr <= 12) return course;
  // Auto-repair legacy corrupted credit values (e.g. room number "78-621" parsed as 78)
  const specMatch = String(course.creditSpec || '').match(/(\d+(?:\.\d+)?)\s*\(\s*\d+\s*-\s*\d+\s*-\s*\d+\s*\)/);
  const repaired = specMatch ? parseFloat(specMatch[1]) : 0;
  return {
    ...course,
    credits: Number.isFinite(repaired) && repaired <= 12 ? repaired : 0
  };
};

export const getAcademicData = (email) => {
  const stored = StorageRepository.get(KEYS.academic, email, true);
  if (!stored || typeof stored !== 'object') {
    return createDefaultAcademicData();
  }
  return {
    ...createDefaultAcademicData(),
    ...stored,
    semesters: Array.isArray(stored.semesters) ? stored.semesters : [],
    enrolledCourses: Array.isArray(stored.enrolledCourses)
      ? stored.enrolledCourses.map(sanitizeEnrolledCourseCredits)
      : [],
    curriculum:
      Array.isArray(stored.curriculum) && stored.curriculum.length > 0
        ? stored.curriculum
        : DEFAULT_CURRICULUM_CATEGORIES.map((c) => ({ ...c })),
    courseCategoryMap:
      stored.courseCategoryMap && typeof stored.courseCategoryMap === 'object'
        ? stored.courseCategoryMap
        : {}
  };
};

export const saveAcademicData = (academicData, email) => {
  const sanitized = {
    ...createDefaultAcademicData(),
    ...(academicData || {}),
    updatedAt: new Date().toISOString()
  };
  StorageRepository.set(KEYS.academic, sanitized, email);
  return sanitized;
};

export const clearAcademicLocalData = (email) => {
  if (!email) return;
  StorageRepository.remove(KEYS.academic, email);
};

export const resetDatabase = (email) => {
  const userEmail = (email || getActiveEmail() || '').toLowerCase().trim();
  
  if (!userEmail) {
    StorageRepository.set(KEYS.assignments, initialAssignments);
    StorageRepository.set(KEYS.courses, initialCourses);
    StorageRepository.set(KEYS.profile, defaultProfile);
    StorageRepository.remove(KEYS.resources);
    StorageRepository.remove(KEYS.lastSync);
    StorageRepository.remove(KEYS.hiddenCourses);
    StorageRepository.remove(KEYS.pinnedItems);
    clearToken();
    return {
      assignments: initialAssignments,
      courses: initialCourses,
      profile: defaultProfile
    };
  } else {
    // Reset user-specific database keys
    StorageRepository.remove('classroom_hub_enable_email_alerts', userEmail);
    StorageRepository.remove('classroom_hub_alert_settings', userEmail);
    StorageRepository.remove('classroom_hub_sunday_digest_time', userEmail);
    StorageRepository.remove('classroom_hub_sent_notifications', userEmail);
    StorageRepository.remove('classroom_hub_notification_ledger', userEmail);
    StorageRepository.remove('classroom_hub_notification_snapshot', userEmail);
    StorageRepository.remove('classroom_hub_discord_telemetry', userEmail);
    StorageRepository.remove('classroom_hub_daily_email_limit', userEmail);
    StorageRepository.remove('classroom_hub_notification_history', userEmail);
    
    StorageRepository.remove(KEYS.assignments, userEmail);
    StorageRepository.remove(KEYS.courses, userEmail);
    StorageRepository.remove(KEYS.profile, userEmail);
    StorageRepository.remove(KEYS.resources, userEmail);
    StorageRepository.remove(KEYS.lastSync, userEmail);
    StorageRepository.remove(KEYS.hiddenCourses, userEmail);
    StorageRepository.remove(KEYS.pinnedItems, userEmail);
    StorageRepository.remove(KEYS.schedule, userEmail);
    StorageRepository.remove(KEYS.exams, userEmail);
    StorageRepository.remove(KEYS.topics, userEmail);
    StorageRepository.remove(KEYS.academic, userEmail);
    StorageRepository.remove(KEYS.courseNotes, userEmail);
    StorageRepository.remove(DELETED_IDS_KEY, userEmail);
    StorageRepository.remove(PREF_HLC_KEY, userEmail);
    StorageRepository.remove(`classroom_hub_calendar_event_map_${userEmail}`);
    StorageRepository.remove(`classroom_hub_calendar_reminder_overrides_${userEmail}`);
    StorageRepository.remove(`classroom_hub_settings_last_updated_${userEmail}`);
    StorageRepository.remove(`classroom_hub_drive_dirty_${userEmail}`);
    StorageRepository.remove(`classroom_hub_sync_outbox_${userEmail}`);
    StorageRepository.remove(`classroom_hub_${userEmail}_language`);
    StorageRepository.remove(`classroom_hub_${userEmail}_ai_chat_history`);
    StorageRepository.remove(`classroom_hub_schema_version_${userEmail}`);
    
    return {
      assignments: [],
      courses: [],
      profile: {}
    };
  }
};

/* Hidden Courses */
export const getHiddenCourses = (email) => {
  const stored = StorageRepository.get(KEYS.hiddenCourses, email, true);
  return stored || [];
};

export const saveHiddenCourses = (hiddenIds, email) => {
  const prev = email ? getHiddenCourses(email) : [];
  const normalized = Array.isArray(hiddenIds) ? Array.from(new Set(hiddenIds.map(String))) : [];
  StorageRepository.set(KEYS.hiddenCourses, normalized, email);
  if (email) {
    updatePrefHlcSet('hiddenCourses', prev, normalized, email);
  }
};

/* Pinned Items (Assignments & Course Resources) */
export const getPinnedItems = (email) => {
  const stored = StorageRepository.get(KEYS.pinnedItems, email, true);
  return Array.isArray(stored) ? stored.map(String) : [];
};

export const savePinnedItems = (pinnedIds, email) => {
  const prev = email ? getPinnedItems(email) : [];
  const normalized = Array.isArray(pinnedIds) ? Array.from(new Set(pinnedIds.map(String))) : [];
  StorageRepository.set(KEYS.pinnedItems, normalized, email);
  if (email) {
    updatePrefHlcSet('pinnedItems', prev, normalized, email);
  }
};

/* Course Notes (Per-Course Study Notes & Saved AI Summaries) */
export const getCourseNotes = (email) => {
  const stored = StorageRepository.get(KEYS.courseNotes, email, true);
  return Array.isArray(stored) ? stored : [];
};

export const saveCourseNotes = (notes, email) => {
  StorageRepository.set(KEYS.courseNotes, Array.isArray(notes) ? notes : [], email);
};

export const addCourseNote = (note, email) => {
  const existing = getCourseNotes(email);
  const nowIso = new Date().toISOString();
  const hlc = nextHlc();
  const newNote = {
    id: `cnote-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    courseId: '',
    course: '',
    courseCode: '',
    title: '',
    content: '',
    source: 'manual',
    sourceFile: '',
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedHlc: hlc,
    ...note,
  };
  const updated = [newNote, ...existing];
  saveCourseNotes(updated, email);
  return updated;
};

export const updateCourseNote = (id, patch, email) => {
  const existing = getCourseNotes(email);
  const nowIso = new Date().toISOString();
  const hlc = nextHlc();
  const updated = existing.map((item) =>
    String(item.id) === String(id) ? { ...item, ...patch, updatedAt: nowIso, updatedHlc: hlc } : item
  );
  saveCourseNotes(updated, email);
  return updated;
};

export const deleteCourseNote = (id, email) => {
  const existing = getCourseNotes(email);
  const updated = existing.filter((item) => String(item.id) !== String(id));
  saveCourseNotes(updated, email);
  if (email) {
    recordDeletedId('courseNotes', id, email);
  }
  return updated;
};

/* Gmail Notifications Scoped Helpers */
export const getEnableEmailAlerts = (email) => {
  const key = 'classroom_hub_enable_email_alerts';
  const val = StorageRepository.get(key, email, true);
  return val === null ? true : val === true || val === 'true';
};

export const setEnableEmailAlerts = (enabled, email) => {
  StorageRepository.set('classroom_hub_enable_email_alerts', enabled, email);
};

export const getSundayDigestTime = (email) => {
  const key = 'classroom_hub_sunday_digest_time';
  return StorageRepository.get(key, email, true) || '18:00';
};

export const setSundayDigestTime = (time, email) => {
  StorageRepository.set('classroom_hub_sunday_digest_time', time, email);
  const stored = StorageRepository.get('classroom_hub_alert_settings', email, true);
  if (stored && typeof stored === 'object') {
    const stamped = stampFieldHlcs(stored, { ...stored, weeklyDigestTime: time });
    StorageRepository.set('classroom_hub_alert_settings', stamped, email);
  }
};

export const getAlertSettings = (email) => {
  const key = 'classroom_hub_alert_settings';
  const stored = StorageRepository.get(key, email, true);
  const sundayTime = getSundayDigestTime(email);
  return migrateAlertSettings(stored, sundayTime);
};

export const saveAlertSettings = (settings, email) => {
  const prev = email ? StorageRepository.get('classroom_hub_alert_settings', email, true) : null;
  const sundayTime = settings?.weeklyDigestTime || getSundayDigestTime(email);
  const normalized = migrateAlertSettings(settings, sundayTime);
  const stamped = email ? stampFieldHlcs(prev, normalized) : normalized;
  StorageRepository.set('classroom_hub_alert_settings', stamped, email);
  if (settings?.weeklyDigestTime && settings.weeklyDigestTime !== getSundayDigestTime(email)) {
    StorageRepository.set('classroom_hub_sunday_digest_time', normalized.weeklyDigestTime, email);
  }
};

export const getSentNotifications = (email) => {
  const key = 'classroom_hub_sent_notifications';
  return StorageRepository.get(key, email, true) || [];
};

export const saveSentNotifications = (records, email) => {
  StorageRepository.set('classroom_hub_sent_notifications', records, email);
};

export const getDailyEmailLimit = (email) => {
  const key = 'classroom_hub_daily_email_limit';
  const stored = StorageRepository.get(key, email, true);
  const defaults = { lastSentDate: '', count: 0 };
  if (!stored) return defaults;
  return { ...defaults, ...stored };
};

const emitNotificationStateChange = (email) => {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('classroom_hub_notifications_updated', { detail: { email } }));
  }
};

export const saveDailyEmailLimit = (limitData, email) => {
  StorageRepository.set('classroom_hub_daily_email_limit', limitData, email);
  emitNotificationStateChange(email);
};

export const getNotificationHistory = (email) => {
  const key = 'classroom_hub_notification_history';
  const stored = StorageRepository.get(key, email, true) || [];
  // Legacy entries created before Read/Unread support lacked `read`; treat them as already read
  // so upgrading does not flood the user's badge with old history.
  return stored.map(entry => ({
    ...entry,
    read: entry.read === false ? false : true
  }));
};

export const saveNotificationHistory = (logs, email) => {
  StorageRepository.set('classroom_hub_notification_history', logs, email);
  emitNotificationStateChange(email);
};

export const addNotificationHistoryLog = (logEntry, email) => {
  const logs = getNotificationHistory(email);
  const nowIso = new Date().toISOString();
  const newLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    sentAt: nowIso,
    updatedAt: nowIso,
    read: false,
    ...logEntry
  };
  const updated = [newLog, ...logs].slice(0, 100);
  saveNotificationHistory(updated, email);
  return updated;
};

export const markNotificationRead = (id, email, read = true) => {
  const logs = getNotificationHistory(email);
  const nowIso = new Date().toISOString();
  let changed = false;
  const updated = logs.map(entry => {
    if (entry.id === id && entry.read !== read) {
      changed = true;
      return { ...entry, read, updatedAt: nowIso };
    }
    return entry;
  });
  if (changed) {
    saveNotificationHistory(updated, email);
  }
  return updated;
};

export const markAllNotificationsRead = (email) => {
  const logs = getNotificationHistory(email);
  const nowIso = new Date().toISOString();
  let changed = false;
  const updated = logs.map(entry => {
    if (!entry.read) {
      changed = true;
      return { ...entry, read: true, updatedAt: nowIso };
    }
    return entry;
  });
  if (changed) {
    saveNotificationHistory(updated, email);
  }
  return updated;
};
