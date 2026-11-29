import { StorageRepository } from '../../repositories/StorageRepository';

export const MAX_ATTACHMENTS = 3;
export const MAX_FILE_BYTES = 2.2 * 1024 * 1024;
export const MAX_PERSISTED_MESSAGES = 40;
export const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/csv',
]);

export const getChatStorageKey = (email) =>
  email ? `classroom_hub_${String(email).toLowerCase().trim()}_ai_chat_history` : '';

export const loadChatHistory = (email) => {
  const key = getChatStorageKey(email);
  if (!key || typeof window === 'undefined') {
    return { messages: [], lastInteractionId: null };
  }
  try {
    const store = StorageRepository.getScopedStorage();
    let raw = store.getItem(key);
    if (!raw && typeof localStorage !== 'undefined' && store !== localStorage) {
      const legacyRaw = localStorage.getItem(key);
      if (legacyRaw) {
        try {
          store.setItem(key, legacyRaw);
        } catch {
          // Ignore quota errors
        }
        localStorage.removeItem(key);
        raw = legacyRaw;
      }
    }
    if (!raw) return { messages: [], lastInteractionId: null };
    const parsed = JSON.parse(raw);
    const messages = Array.isArray(parsed?.messages)
      ? parsed.messages
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && (m.content || (Array.isArray(m.attachments) && m.attachments.length > 0)))
          .slice(-MAX_PERSISTED_MESSAGES)
      : [];
    const lastInteractionId =
      typeof parsed?.lastInteractionId === 'string' && parsed.lastInteractionId.trim()
        ? parsed.lastInteractionId.trim()
        : null;
    return { messages, lastInteractionId };
  } catch {
    return { messages: [], lastInteractionId: null };
  }
};

export const saveChatHistory = (email, messages, lastInteractionId) => {
  const key = getChatStorageKey(email);
  if (!key || typeof window === 'undefined') return;
  try {
    const store = StorageRepository.getScopedStorage();
    if (!Array.isArray(messages) || messages.length === 0) {
      store.removeItem(key);
      if (typeof localStorage !== 'undefined' && store !== localStorage) {
        localStorage.removeItem(key);
      }
      return;
    }
    const compactMessages = messages.slice(-MAX_PERSISTED_MESSAGES).map((msg) => ({
      id: msg.id,
      role: msg.role,
      content: msg.content || '',
      createdAt: msg.createdAt || Date.now(),
      ...(Array.isArray(msg.attachments) && msg.attachments.length > 0
        ? {
            attachments: msg.attachments.map((att) => ({
              id: att.id,
              name: att.name,
              isImage: Boolean(att.isImage),
              isDriveFile: Boolean(att.isDriveFile),
            })),
          }
        : {}),
      ...(Array.isArray(msg.fetchedFiles) && msg.fetchedFiles.length > 0
        ? { fetchedFiles: msg.fetchedFiles }
        : {}),
      ...(msg.targetAssignmentId ? { targetAssignmentId: msg.targetAssignmentId } : {}),
      ...(msg.targetResourceId ? { targetResourceId: msg.targetResourceId } : {}),
      ...(msg.targetCourseId ? { targetCourseId: msg.targetCourseId } : {}),
      ...(msg.targetCourse ? { targetCourse: msg.targetCourse } : {}),
      ...(msg.sourceTitle ? { sourceTitle: msg.sourceTitle } : {}),
    }));
    store.setItem(
      key,
      JSON.stringify({
        messages: compactMessages,
        lastInteractionId: lastInteractionId || null,
        updatedAt: Date.now(),
      })
    );
    if (typeof localStorage !== 'undefined' && store !== localStorage) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
};

export const clearChatHistory = (email) => {
  const key = getChatStorageKey(email);
  if (!key || typeof window === 'undefined') return;
  try {
    StorageRepository.getScopedStorage().removeItem(key);
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
};

export const copyTextToClipboard = async (text) => {
  const value = String(text || '');
  if (!value) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const el = document.createElement('textarea');
      el.value = value;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
};

export const readFileAsAttachment = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      const mimeType = String(file.type || '').toLowerCase();
      resolve({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name || (mimeType.startsWith('image/') ? 'image.png' : 'document.pdf'),
        mimeType,
        sizeBytes: file.size || 0,
        isImage: mimeType.startsWith('image/'),
        previewUrl: mimeType.startsWith('image/') ? dataUrl : '',
        data: base64Data,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

export const formatChatTime = (timestamp, lang) => {
  if (!timestamp) return '';
  try {
    return new Date(timestamp).toLocaleTimeString(lang === 'en' ? 'en-US' : 'th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

export const localizeAssistantError = (error, lang) => {
  const code = error?.code || '';
  const status = Number(error?.status || 0);

  if (code === 'MISSING_API_KEY') {
    return lang === 'en'
      ? 'GEMINI_API_KEY is not set on the server yet. Add GEMINI_API_KEY to your .env or Vercel Environment Variables.'
      : 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ที่ฝั่งเซิร์ฟเวอร์ กรุณาเพิ่มค่า GEMINI_API_KEY ในไฟล์ .env หรือในหน้าตั้งค่า Vercel';
  }
  if (code === 'UNAUTHORIZED' || status === 401) {
    return lang === 'en'
      ? 'Your Google session expired. Please reconnect Google Classroom to use Study Assistant.'
      : 'เซสชัน Google หมดอายุ กรุณากดเชื่อมต่อ Google Classroom ใหม่อีกครั้งเพื่อใช้งานผู้ช่วยการเรียน';
  }
  if (code === 'USER_DAILY_LIMIT') {
    return lang === 'en'
      ? "You have reached today's Study Assistant quota. Please try again tomorrow."
      : 'คุณใช้งานครบโควตารายวันของผู้ช่วย AI แล้ว กรุณาลองใหม่อีกครั้งในวันพรุ่งนี้';
  }
  if (code === 'USER_RPM_LIMIT' || code === 'UPSTREAM_QUOTA_EXCEEDED' || status === 429) {
    return lang === 'en'
      ? 'Too many requests right now. Please wait about a minute and try again.'
      : 'มีการเรียกใช้งานถี่เกินไปในขณะนี้ กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';
  }
  return lang === 'en'
    ? error?.message || 'Unable to reach Study Assistant right now.'
    : 'ไม่สามารถเชื่อมต่อกับผู้ช่วย AI ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง';
};
