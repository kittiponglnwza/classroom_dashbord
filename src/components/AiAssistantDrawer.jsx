import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useLocation, useInRouterContext } from 'react-router-dom';
import {
  X,
  Minus,
  Maximize2,
  Minimize2,
  Send,
  RotateCcw,
  AlertCircle,
  Square,
  ChevronLeft,
  Paperclip,
  FileText,
  Copy,
  Check,
  BookmarkPlus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useClassroom } from '../contexts/ClassroomContext';
import { useClassroomUI } from '../contexts/ClassroomUIContext';
import { useToast } from '../hooks/useToast';
import { getCourseDotClass } from '../utils/colors';
import { examRepository } from '../repositories/examRepository';
import { StorageRepository } from '../repositories/StorageRepository';
import { buildWorkspaceSnapshot, sendGeminiMessage } from '../services/api/geminiApi';

const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 2.2 * 1024 * 1024;
const MAX_PERSISTED_MESSAGES = 40;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/csv',
]);

const getChatStorageKey = (email) =>
  email ? `classroom_hub_${String(email).toLowerCase().trim()}_ai_chat_history` : '';

const loadChatHistory = (email) => {
  const key = getChatStorageKey(email);
  if (!key || typeof window === 'undefined') {
    return { messages: [], lastInteractionId: null };
  }
  try {
    const store = StorageRepository.getScopedStorage();
    let raw = store.getItem(key);
    // Migrate legacy localStorage copy into sessionStorage when Remember me is off, and purge from disk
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

const saveChatHistory = (email, messages, lastInteractionId) => {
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

const clearChatHistory = (email) => {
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

const copyTextToClipboard = async (text) => {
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

const readFileAsAttachment = (file) =>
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

function AssistantAvatar({ size = 'md', showStatus = false }) {
  const dimClass =
    size === 'lg'
      ? 'w-14 h-14'
      : size === 'sm'
        ? 'w-7 h-7'
        : 'w-9 h-9';
  const imgClass =
    size === 'lg'
      ? 'w-8 h-8'
      : size === 'sm'
        ? 'w-4 h-4'
        : 'w-5 h-5';

  return (
    <div className={`relative ${dimClass} rounded-full bg-[var(--surface-elevated)] border border-[var(--border-strong)] flex items-center justify-center shrink-0 select-none`}>
      <img src="/Logo.svg" alt="Study Assistant" className={`${imgClass} rounded select-none`} />
      {showStatus && (
        <span
          className={`absolute bottom-0 right-0 ${
            size === 'lg' ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'
          } rounded-full bg-[#31A24C] ring-2 ring-[#12151E]`}
        />
      )}
    </div>
  );
}

function renderInlineSegments(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-medium text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-black/30 border border-white/10 font-mono text-[11.5px] text-[#7CC4FA] break-words [overflow-wrap:anywhere]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-[#D6DCE8]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

function FormattedAssistantReply({ content }) {
  const lines = String(content || '').split(/\r?\n/);
  const blocks = [];
  let currentList = null;

  const flushList = () => {
    if (!currentList) return;
    blocks.push(currentList);
    currentList = null;
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      return;
    }

    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push({ type: 'heading', key: `h-${index}`, text: headingMatch[1] });
      return;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!currentList || currentList.listType !== 'ul') {
        flushList();
        currentList = { type: 'list', listType: 'ul', key: `ul-${index}`, items: [] };
      }
      currentList.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (!currentList || currentList.listType !== 'ol') {
        flushList();
        currentList = { type: 'list', listType: 'ol', key: `ol-${index}`, items: [] };
      }
      currentList.items.push(orderedMatch[2]);
      return;
    }

    flushList();
    blocks.push({ type: 'p', key: `p-${index}`, text: trimmed });
  });

  flushList();

  return (
    <div className="space-y-2 text-[13.5px] leading-[1.48] text-[#EEF0F5] min-w-0 break-words [overflow-wrap:anywhere]">
      {blocks.map((block) => {
        if (block.type === 'heading') {
          return (
            <h4 key={block.key} className="text-[13.5px] font-medium text-white pt-0.5 break-words">
              {renderInlineSegments(block.text)}
            </h4>
          );
        }
        if (block.type === 'list') {
          const ListTag = block.listType === 'ol' ? 'ol' : 'ul';
          const listClass =
            block.listType === 'ol'
              ? 'list-decimal pl-4 space-y-1 marker:text-[var(--text-muted)] marker:font-mono'
              : 'list-disc pl-4 space-y-1 marker:text-[var(--text-muted)]';
          return (
            <ListTag key={block.key} className={listClass}>
              {block.items.map((item, i) => (
                <li key={i} className="break-words [overflow-wrap:anywhere]">{renderInlineSegments(item)}</li>
              ))}
            </ListTag>
          );
        }
        return <p key={block.key} className="break-words [overflow-wrap:anywhere]">{renderInlineSegments(block.text)}</p>;
      })}
    </div>
  );
}

const formatChatTime = (timestamp, lang) => {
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

const localizeAssistantError = (error, lang) => {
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
      ? 'You have reached today\'s Study Assistant quota. Please try again tomorrow.'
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

function RoutePathWatcher({ onRouteChange }) {
  const location = useLocation();
  useEffect(() => {
    onRouteChange({
      pathname: location?.pathname || '',
      search: location?.search || '',
    });
  }, [location?.pathname, location?.search, onRouteChange]);
  return null;
}

export default function AiAssistantDrawer({ isOpen, onClose }) {
  const { isLoggedIn = false, profile = {}, login } = useAuth() || {};
  const { lang = 'th' } = useSettings() || {};
  const {
    schedule = [],
    assignments = [],
    courses = [],
    resources = [],
    handleNotesChange,
    handleAddCourseNote,
  } = useClassroom() || {};
  const { visibleAssignments = [], visibleCourses = [], visibleResources = [] } = useClassroomUI() || {};
  const { addToast } = useToast() || {};
  const inRouter = useInRouterContext();

  const activeEmail = (profile?.email || '').toLowerCase().trim();
  const initialHistory = useMemo(() => loadChatHistory(activeEmail), [activeEmail]);

  const [messages, setMessages] = useState(() => initialHistory.messages);
  const [inputValue, setInputValue] = useState('');
  const [pendingFiles, setPendingFiles] = useState([]);
  const [needsDriveReconnect, setNeedsDriveReconnect] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [lastInteractionId, setLastInteractionId] = useState(() => initialHistory.lastInteractionId);
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const [savedNoteMsgId, setSavedNoteMsgId] = useState(null);
  const [notePickerMsgId, setNotePickerMsgId] = useState(null);
  const [currentRoute, setCurrentRoute] = useState({ pathname: '', search: '' });

  const abortRef = useRef(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const copyTimerRef = useRef(null);
  const saveNoteTimerRef = useRef(null);

  useEffect(() => {
    if (!activeEmail) return;
    saveChatHistory(activeEmail, messages, lastInteractionId);
  }, [activeEmail, messages, lastInteractionId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (saveNoteTimerRef.current) clearTimeout(saveNoteTimerRef.current);
    };
  }, []);

  const routeAssignmentId = useMemo(() => {
    const match = String(currentRoute.pathname || '').match(/^\/assignments\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }, [currentRoute.pathname]);

  const routeResourceId = useMemo(() => {
    const match = String(currentRoute.pathname || '').match(/^\/resources\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }, [currentRoute.pathname]);

  const routeResource = useMemo(() => {
    if (!routeResourceId) return null;
    return (
      visibleResources.find((r) => String(r.id) === String(routeResourceId)) ||
      resources.find((r) => String(r.id) === String(routeResourceId)) ||
      null
    );
  }, [routeResourceId, visibleResources, resources]);

  const routeSelectedCourseName = useMemo(() => {
    if (!String(currentRoute.pathname || '').startsWith('/courses')) return '';
    try {
      const params = new URLSearchParams(currentRoute.search || '');
      return params.get('selected') || '';
    } catch {
      return '';
    }
  }, [currentRoute.pathname, currentRoute.search]);

  const allSelectableCourses = useMemo(() => {
    const combined = [...visibleCourses, ...courses];
    const seen = new Set();
    const deduped = [];
    for (const item of combined) {
      if (!item?.name) continue;
      const key = String(item.id || item.name);
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
    }
    return deduped;
  }, [visibleCourses, courses]);

  const allSelectableAssignments = useMemo(() => {
    const combined = [...visibleAssignments, ...assignments];
    const seen = new Set();
    const deduped = [];
    for (const item of combined) {
      if (!item?.id) continue;
      const key = String(item.id);
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
    }
    return deduped;
  }, [visibleAssignments, assignments]);

  const cachedExams = useMemo(() => {
    const res = examRepository.getCachedExams(activeEmail);
    if (!res.success || !res.data) return [];
    return [...(res.data.exams || []), ...(res.data.manualExams || [])];
  }, [activeEmail]);

  const pendingTaskCount = useMemo(
    () => visibleAssignments.filter((a) => a && a.status !== 'done' && a.status !== 'read').length,
    [visibleAssignments]
  );

  const activeScheduleCount = useMemo(
    () => schedule.filter((s) => s && !s.deletedAt).length,
    [schedule]
  );

  const starterPrompts = useMemo(
    () =>
      lang === 'en'
        ? [
            {
              label: 'Prioritize urgent assignments',
              prompt: 'Summarize my pending and overdue assignments sorted by urgency and tell me what to tackle first today.',
            },
            {
              label: 'Plan this week\'s study blocks',
              prompt: 'Look at my weekly class timetable and pending deadlines, then suggest realistic study blocks for this week.',
            },
            {
              label: 'Today\'s classes & nearest deadlines',
              prompt: 'What classes do I have today, and which assignments are due soonest?',
            },
            {
              label: 'Build an exam prep checklist',
              prompt: 'Based on my courses and saved exam dates, create a concise exam preparation plan.',
            },
          ]
        : [
            {
              label: 'จัดลำดับงานด่วนที่ควรทำก่อน',
              prompt: 'ช่วยสรุปงานค้างและงานที่เลยกำหนดส่ง เรียงตามความเร่งด่วน พร้อมแนะนำว่าวันนี้ควรเริ่มทำชิ้นไหนก่อน',
            },
            {
              label: 'วางแผนแบ่งเวลาทำงานสัปดาห์นี้',
              prompt: 'ดูตารางเรียนรายสัปดาห์ควบคู่กับเดดไลน์งาน แล้วช่วยจัดตารางแบ่งเวลาเคลียร์งานและทบทวนบทเรียนให้หน่อย',
            },
            {
              label: 'เช็คตารางเรียนวันนี้และงานใกล้ส่ง',
              prompt: 'วันนี้มีเรียนวิชาอะไรกี่โมงบ้าง และมีงานชิ้นไหนที่ใกล้ถึงกำหนดส่งที่สุด',
            },
            {
              label: 'วางแผนอ่านหนังสือเตรียมสอบ',
              prompt: 'ช่วยวางแผนอ่านหนังสือเตรียมสอบจากรายวิชาและตารางสอบที่มีอยู่ในระบบแบบกระชับทำตามได้จริง',
            },
          ],
    [lang]
  );

  const handleCloseDrawer = useCallback(() => {
    setIsMinimized(false);
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleCloseDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleCloseDrawer]);

  useEffect(() => {
    if (isOpen && !isMinimized) {
      const timer = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen, isMinimized]);

  useEffect(() => {
    if (isOpen && !isMinimized && messagesEndRef.current?.scrollIntoView) {
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      messagesEndRef.current.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  }, [messages, isLoading, isOpen, isMinimized]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleStopRequest = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsLoading(false);
  }, []);

  const handleResetChat = useCallback(() => {
    handleStopRequest();
    setMessages([]);
    setPendingFiles([]);
    setNeedsDriveReconnect(false);
    setNotePickerMsgId(null);
    setLastInteractionId(null);
    setErrorBanner('');
    clearChatHistory(activeEmail);
  }, [handleStopRequest, activeEmail]);

  const handleCopyReply = useCallback(
    async (msgId, content) => {
      const ok = await copyTextToClipboard(content);
      if (!ok) return;
      setCopiedMsgId(msgId);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedMsgId(null), 1800);
      addToast?.(lang === 'en' ? 'Copied reply to clipboard' : 'คัดลอกคำตอบแล้ว', 'success');
    },
    [addToast, lang]
  );

  const resolveTargetCourse = useCallback(
    (msg) => {
      const targetId = msg?.targetCourseId || routeResource?.courseId || '';
      const targetName = msg?.targetCourse || routeResource?.course || routeSelectedCourseName || '';
      if (targetId) {
        const byId = allSelectableCourses.find((c) => String(c.id) === String(targetId));
        if (byId) return byId;
      }
      if (targetName) {
        const byName = allSelectableCourses.find((c) => c.name === targetName);
        if (byName) return byName;
      }
      return null;
    },
    [allSelectableCourses, routeSelectedCourseName, routeResource]
  );

  const handleSaveReplyToCourse = useCallback(
    (msg, targetCourse) => {
      if (!targetCourse?.name || !handleAddCourseNote) return;
      const firstLine = String(msg.content || '')
        .split(/\r?\n/)
        .map((line) => line.replace(/^[#*\-\s•]+/, '').replace(/\*\*/g, '').trim())
        .find(Boolean);
      const sourceFile = Array.isArray(msg.fetchedFiles) && msg.fetchedFiles.length > 0 ? msg.fetchedFiles[0] : '';
      const linkedResourceId = msg.targetResourceId || routeResourceId || '';
      const resolvedSourceTitle = msg.sourceTitle || routeResource?.title || '';
      const noteTitle =
        sourceFile ||
        resolvedSourceTitle ||
        (firstLine ? firstLine.slice(0, 64) + (firstLine.length > 64 ? '...' : '') : '') ||
        (lang === 'en' ? 'AI Summary' : 'สรุปจาก AI');

      handleAddCourseNote({
        courseId: targetCourse.id || '',
        course: targetCourse.name,
        courseCode: targetCourse.code || '',
        title: noteTitle,
        content: msg.content,
        source: 'ai',
        sourceFile,
        ...(linkedResourceId ? { sourceResourceId: String(linkedResourceId) } : {}),
        ...(resolvedSourceTitle ? { sourceTitle: resolvedSourceTitle } : {}),
      });

      setNotePickerMsgId(null);
      setSavedNoteMsgId(msg.id);
      if (saveNoteTimerRef.current) clearTimeout(saveNoteTimerRef.current);
      saveNoteTimerRef.current = setTimeout(() => setSavedNoteMsgId(null), 2200);

      addToast?.(
        lang === 'en'
          ? `Saved to "${targetCourse.name}" notes`
          : `บันทึกลงโน้ตวิชา "${targetCourse.name}" แล้ว`,
        'success'
      );
    },
    [handleAddCourseNote, routeResourceId, routeResource?.title, lang, addToast]
  );

  const handleSaveReplyToAssignment = useCallback(
    (msg, targetAssignment) => {
      if (!targetAssignment?.id || !handleNotesChange) return;
      const dateStamp = new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'th-TH', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      const sourceFile = Array.isArray(msg.fetchedFiles) && msg.fetchedFiles.length > 0 ? msg.fetchedFiles[0] : '';
      const sourceTag =
        Array.isArray(msg.fetchedFiles) && msg.fetchedFiles.length > 0
          ? ` (${msg.fetchedFiles.join(', ')})`
          : '';
      const header =
        lang === 'en'
          ? `--- AI Summary${sourceTag} · ${dateStamp} ---`
          : `--- สรุปจาก AI${sourceTag} · ${dateStamp} ---`;
      const existing = String(targetAssignment.notes || '').trimEnd();
      const merged = existing ? `${existing}\n\n${header}\n${msg.content}` : `${header}\n${msg.content}`;

      handleNotesChange(targetAssignment.id, merged);

      // Also mirror as a linked AI Summary in Course Notes so it stays synced across the course tab & StudyNotesPanel
      if (handleAddCourseNote && targetAssignment.course) {
        handleAddCourseNote({
          courseId: targetAssignment.courseId || '',
          course: targetAssignment.course,
          courseCode: targetAssignment.courseCode || '',
          title: sourceFile || targetAssignment.title || (lang === 'en' ? 'AI Summary' : 'สรุปจาก AI'),
          content: msg.content,
          source: 'ai',
          sourceFile,
          sourceAssignmentId: String(targetAssignment.id),
          sourceTitle: targetAssignment.title || '',
        });
      }

      setNotePickerMsgId(null);
      setSavedNoteMsgId(msg.id);
      if (saveNoteTimerRef.current) clearTimeout(saveNoteTimerRef.current);
      saveNoteTimerRef.current = setTimeout(() => setSavedNoteMsgId(null), 2200);

      addToast?.(
        lang === 'en'
          ? `Saved to notes for "${targetAssignment.title}"`
          : `บันทึกลงโน้ตงาน "${targetAssignment.title}" แล้ว`,
        'success'
      );
    },
    [handleNotesChange, handleAddCourseNote, lang, addToast]
  );

  const handleTriggerSaveNote = useCallback(
    (msg) => {
      // 1. If opened on or from a specific Assignment Detail page, save to that assignment's note
      const preferredAssignId = msg.targetAssignmentId || routeAssignmentId;
      if (preferredAssignId && handleNotesChange) {
        const directAssign = allSelectableAssignments.find((a) => String(a.id) === String(preferredAssignId));
        if (directAssign) {
          handleSaveReplyToAssignment(msg, directAssign);
          return;
        }
      }

      // 2. If tied to a specific Course (from Ask AI on a course file or while inside that course), save directly to Course Notes
      if (handleAddCourseNote) {
        const directCourse = resolveTargetCourse(msg);
        if (directCourse) {
          handleSaveReplyToCourse(msg, directCourse);
          return;
        }
        if (allSelectableCourses.length > 0) {
          setNotePickerMsgId((prev) => (prev === msg.id ? null : msg.id));
          return;
        }
      }

      addToast?.(
        lang === 'en' ? 'No courses available to save notes to.' : 'ยังไม่มีรายวิชาสำหรับบันทึกโน้ต',
        'info'
      );
    },
    [
      routeAssignmentId,
      handleNotesChange,
      allSelectableAssignments,
      handleSaveReplyToAssignment,
      handleAddCourseNote,
      resolveTargetCourse,
      handleSaveReplyToCourse,
      allSelectableCourses.length,
      addToast,
      lang,
    ]
  );

  const processSelectedFiles = useCallback(
    async (fileList) => {
      const rawArray = Array.from(fileList || []);
      if (rawArray.length === 0) return;

      setErrorBanner('');
      const availableSlots = MAX_ATTACHMENTS - pendingFiles.length;
      if (availableSlots <= 0) {
        setErrorBanner(
          lang === 'en'
            ? `You can attach up to ${MAX_ATTACHMENTS} files per message.`
            : `แนบไฟล์ได้สูงสุด ${MAX_ATTACHMENTS} ไฟล์ต่อข้อความ`
        );
        return;
      }

      const candidates = rawArray.slice(0, availableSlots);
      const validAdditions = [];

      for (const file of candidates) {
        const mime = String(file.type || '').toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(mime)) {
          setErrorBanner(
            lang === 'en'
              ? `Unsupported file "${file.name}". Please attach PNG, JPG, WEBP, GIF, PDF, or CSV.`
              : `ไม่รองรับไฟล์ "${file.name}" กรุณาแนบรูปภาพ (PNG, JPG, WEBP) หรือไฟล์ PDF / CSV`
          );
          continue;
        }
        if (file.size > MAX_FILE_BYTES) {
          setErrorBanner(
            lang === 'en'
              ? `File "${file.name}" exceeds the 2.2 MB limit.`
              : `ไฟล์ "${file.name}" มีขนาดเกิน 2.2 MB กรุณาย่อขนาดไฟล์ก่อนแนบ`
          );
          continue;
        }
        try {
          const parsed = await readFileAsAttachment(file);
          validAdditions.push(parsed);
        } catch {
          setErrorBanner(
            lang === 'en' ? `Could not read file "${file.name}".` : `ไม่สามารถอ่านไฟล์ "${file.name}" ได้`
          );
        }
      }

      if (validAdditions.length > 0) {
        setPendingFiles((prev) => [...prev, ...validAdditions].slice(0, MAX_ATTACHMENTS));
      }
    },
    [pendingFiles.length, lang]
  );

  const handleFileInputChange = (e) => {
    const files = e.target?.files;
    if (files && files.length > 0) {
      processSelectedFiles(files);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePasteInput = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file') {
        const blob = item.getAsFile();
        if (blob) pastedFiles.push(blob);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      processSelectedFiles(pastedFiles);
    }
  };

  const handleRemovePendingFile = (id) => {
    setPendingFiles((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSend = useCallback(
    async (overridePrompt, overrideDriveFiles = null, meta = null) => {
      const isOverride = typeof overridePrompt === 'string';
      const textToSend = isOverride ? overridePrompt.trim() : inputValue.trim();
      const filesToSend = isOverride ? [] : pendingFiles;
      const driveFilesToSend = Array.isArray(overrideDriveFiles) ? overrideDriveFiles : [];
      const targetAssignmentId = meta?.assignmentId || routeAssignmentId || '';
      const targetResourceId = meta?.resourceId || driveFilesToSend[0]?.resourceId || routeResourceId || '';
      const targetCourseId = meta?.courseId || driveFilesToSend[0]?.courseId || routeResource?.courseId || '';
      const targetCourse = meta?.course || driveFilesToSend[0]?.course || routeResource?.course || routeSelectedCourseName || '';
      const sourceTitle = meta?.sourceTitle || driveFilesToSend[0]?.sourceTitle || routeResource?.title || '';

      if ((!textToSend && filesToSend.length === 0 && driveFilesToSend.length === 0) || isLoading) return;

      if (!isLoggedIn) {
        setErrorBanner(
          lang === 'en'
            ? 'Please connect Google Classroom before using Study Assistant.'
            : 'กรุณาเชื่อมต่อบัญชี Google Classroom ก่อนเริ่มใช้งานผู้ช่วย AI'
        );
        return;
      }

      setErrorBanner('');
      if (!isOverride) {
        setInputValue('');
        setPendingFiles([]);
      }

      const nowTs = Date.now();
      const userMsg = {
        id: `u-${nowTs}`,
        role: 'user',
        content: textToSend,
        attachments: [
          ...filesToSend.map((f) => ({
            id: f.id,
            name: f.name,
            isImage: f.isImage,
            previewUrl: f.previewUrl,
          })),
          ...driveFilesToSend.map((df, idx) => ({
            id: df.id || `df-${nowTs}-${idx}`,
            name: df.name,
            isImage: false,
            isDriveFile: true,
          })),
        ],
        createdAt: nowTs,
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      const contextSnapshot = buildWorkspaceSnapshot({
        assignments: visibleAssignments,
        courses: visibleCourses,
        resources: visibleResources,
        schedule,
        exams: cachedExams,
        profile,
        lang,
      });

      const result = await sendGeminiMessage({
        message: textToSend,
        files: filesToSend.map((f) => ({
          name: f.name,
          mimeType: f.mimeType,
          data: f.data,
        })),
        driveFiles: driveFilesToSend,
        previousInteractionId: lastInteractionId,
        context: contextSnapshot,
        signal: controller.signal,
      });

      if (abortRef.current === controller) {
        abortRef.current = null;
      }

      if (!result.success) {
        setIsLoading(false);
        if (result.error?.name === 'AbortError') return;
        setErrorBanner(localizeAssistantError(result.error, lang));
        return;
      }

      if (result.data.drivePermissionWarning) {
        setNeedsDriveReconnect(true);
      }

      const replyTs = Date.now();
      setLastInteractionId(result.data.interactionId || null);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${replyTs}`,
          role: 'assistant',
          content: result.data.reply,
          fetchedFiles: result.data.fetchedRemoteFiles || [],
          ...(targetAssignmentId ? { targetAssignmentId } : {}),
          ...(targetResourceId ? { targetResourceId } : {}),
          ...(targetCourseId ? { targetCourseId } : {}),
          ...(targetCourse ? { targetCourse } : {}),
          ...(sourceTitle ? { sourceTitle } : {}),
          createdAt: replyTs,
        },
      ]);
      setIsLoading(false);
    },
    [
      inputValue,
      pendingFiles,
      isLoading,
      isLoggedIn,
      lang,
      visibleAssignments,
      visibleCourses,
      visibleResources,
      schedule,
      cachedExams,
      profile,
      lastInteractionId,
      routeAssignmentId,
      routeResourceId,
      routeResource,
      routeSelectedCourseName,
    ]
  );

  useEffect(() => {
    const handleOpenWithFile = (event) => {
      const detail = event?.detail || {};
      const reqDriveFiles = Array.isArray(detail.driveFiles)
        ? detail.driveFiles
        : detail.driveFile
          ? [detail.driveFile]
          : [];
      const reqPrompt =
        detail.prompt ||
        (reqDriveFiles.length > 0
          ? lang === 'en'
            ? 'Summarize the key points from this file.'
            : 'สรุปเนื้อหาสำคัญจากไฟล์นี้ให้หน่อย'
          : '');
      if (reqPrompt || reqDriveFiles.length > 0) {
        setIsMinimized(false);
        handleSend(reqPrompt, reqDriveFiles, {
          assignmentId: detail.assignmentId || '',
          resourceId: detail.resourceId || reqDriveFiles[0]?.resourceId || '',
          courseId: detail.courseId || reqDriveFiles[0]?.courseId || '',
          course: detail.course || reqDriveFiles[0]?.course || '',
          sourceTitle: reqDriveFiles[0]?.sourceTitle || '',
        });
      }
    };
    window.addEventListener('classroom_hub_open_assistant', handleOpenWithFile);
    return () => window.removeEventListener('classroom_hub_open_assistant', handleOpenWithFile);
  }, [lang, handleSend]);

  const handleKeyDownInput = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.nativeEvent?.isComposing || e.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      handleSend();
    }
  };

  if (!isOpen) {
    return inRouter ? <RoutePathWatcher onRouteChange={setCurrentRoute} /> : null;
  }

  const summaryStatsText =
    lang === 'en'
      ? `${pendingTaskCount} tasks · ${activeScheduleCount} classes · ${cachedExams.length} exams`
      : `งานค้าง ${pendingTaskCount} · ตารางเรียน ${activeScheduleCount} · สอบ ${cachedExams.length}`;

  if (isMinimized) {
    return (
      <div
        role="region"
        aria-label={lang === 'en' ? 'Minimized Study Assistant chat' : 'แชทผู้ช่วยการเรียนที่ย่อไว้'}
        className="fixed bottom-4 right-6 z-50 w-72 h-12 rounded-full bg-[#161A24] border border-[var(--border-strong)] shadow-[0_10px_32px_rgba(0,0,0,0.55)] px-2.5 flex items-center justify-between gap-2 animate-fade-in"
      >
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer focus-visible:outline-none"
        >
          <AssistantAvatar size="sm" showStatus />
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-[var(--text-heading)] truncate leading-tight">
              {lang === 'en' ? 'Study Assistant' : 'ผู้ช่วยวางแผนการเรียน'}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] truncate leading-tight">
              {isLoading
                ? lang === 'en'
                  ? 'Typing...'
                  : 'กำลังพิมพ์...'
                : lang === 'en'
                  ? 'Active now'
                  : 'กำลังใช้งาน'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={handleCloseDrawer}
          aria-label={lang === 'en' ? 'Close Study Assistant' : 'ปิดผู้ช่วยการเรียน'}
          className="w-7 h-7 rounded-full hover:bg-white/10 text-[var(--text-secondary)] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X size={15} strokeWidth={1.75} />
        </button>
      </div>
    );
  }

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const canSendNow = Boolean(inputValue.trim() || pendingFiles.length > 0) && !isLoading;

  return (
    <>
      {inRouter && <RoutePathWatcher onRouteChange={setCurrentRoute} />}
      <section
        role="dialog"
        aria-modal="false"
        aria-label={lang === 'en' ? 'Study Assistant' : 'ผู้ช่วยวางแผนการเรียน'}
        data-expanded={isExpanded ? 'true' : 'false'}
        className={`fixed z-50 bg-[#12151E] sm:rounded-2xl sm:border sm:border-[var(--border-strong)] sm:shadow-[0_16px_48px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden animate-fade-in transition-[width,height,bottom,right] duration-200 ${
          isExpanded
            ? 'inset-0 sm:inset-y-3 sm:right-3 sm:left-auto w-full h-dvh sm:w-[560px] lg:w-[640px] sm:h-[calc(100dvh-1.5rem)]'
            : 'inset-0 sm:inset-auto sm:bottom-4 sm:right-6 w-full h-dvh sm:w-[380px] sm:h-[560px] sm:max-h-[calc(100dvh-2rem)]'
        }`}
      >
      {/* IG DM / Messenger Top Chat Header */}
      <header className="h-14 px-3 border-b border-white/[0.08] bg-[#161A24] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleCloseDrawer}
            aria-label={lang === 'en' ? 'Back' : 'ย้อนกลับ'}
            className="sm:hidden w-9 h-9 -ml-1 rounded-full hover:bg-white/10 flex items-center justify-center text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <ChevronLeft size={20} strokeWidth={1.75} />
          </button>

          <AssistantAvatar size="md" showStatus />

          <div className="min-w-0">
            <h2 className="text-[13.5px] font-medium text-white truncate leading-snug">
              {lang === 'en' ? 'Study Assistant' : 'ผู้ช่วยวางแผนการเรียน'}
            </h2>
            <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] truncate leading-snug">
              {summaryStatsText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetChat}
              title={lang === 'en' ? 'Reset chat' : 'ล้างแชทเริ่มใหม่'}
              aria-label={lang === 'en' ? 'New conversation' : 'เริ่มบทสนทนาใหม่'}
              className="w-8 h-8 rounded-full hover:bg-white/10 text-[var(--text-secondary)] hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0084FF]"
            >
              <RotateCcw size={15} strokeWidth={1.75} />
            </button>
          )}

          <button
            type="button"
            data-testid="assistant-expand-btn"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={
              isExpanded
                ? lang === 'en'
                  ? 'Compact view'
                  : 'ย่อกลับขนาดปกติ'
                : lang === 'en'
                  ? 'Expand to side panel'
                  : 'ขยายเต็มด้านข้าง'
            }
            aria-label={
              isExpanded
                ? lang === 'en'
                  ? 'Compact chat window'
                  : 'ย่อกลับขนาดปกติ'
                : lang === 'en'
                  ? 'Expand to side panel'
                  : 'ขยายเป็นแผงด้านข้าง'
            }
            className="hidden sm:flex w-8 h-8 rounded-full hover:bg-white/10 text-[var(--text-secondary)] hover:text-white items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0084FF]"
          >
            {isExpanded ? <Minimize2 size={15} strokeWidth={1.75} /> : <Maximize2 size={15} strokeWidth={1.75} />}
          </button>

          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            title={lang === 'en' ? 'Minimize' : 'ย่อหน้าต่างแชท'}
            aria-label={lang === 'en' ? 'Minimize chat' : 'ย่อหน้าต่างแชท'}
            className="hidden sm:flex w-8 h-8 rounded-full hover:bg-white/10 text-[var(--text-secondary)] hover:text-white items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0084FF]"
          >
            <Minus size={16} strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={handleCloseDrawer}
            title={lang === 'en' ? 'Close' : 'ปิดแชท'}
            aria-label={lang === 'en' ? 'Close Study Assistant' : 'ปิดผู้ช่วยการเรียน'}
            className="w-8 h-8 rounded-full hover:bg-white/10 text-[var(--text-secondary)] hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0084FF]"
          >
            <X size={17} strokeWidth={1.75} />
          </button>
        </div>
      </header>

      {/* IG DM / Messenger Thread Stream */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden px-3.5 py-4 space-y-3">
        {/* IG Direct Profile Intro Header */}
        <div className="flex flex-col items-center text-center pt-2 pb-3 px-3 space-y-2">
          <AssistantAvatar size="lg" showStatus />
          <div className="space-y-0.5">
            <h3 className="text-[15px] font-medium text-white">
              {lang === 'en' ? 'Study Assistant' : 'ผู้ช่วยวางแผนการเรียน'}
            </h3>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {lang === 'en'
                ? 'Classroom Hub · Reads tasks, schedules & attached PDFs/images'
                : 'Classroom Hub · รู้ข้อมูลงานค้าง และอ่านรูปโจทย์/ไฟล์ PDF ที่ส่งในแชทได้'}
            </p>
          </div>
        </div>

        {!isLoggedIn && (
          <div className="mx-1 rounded-2xl bg-[#1D2230] border border-white/[0.08] p-3.5 flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-secondary)] leading-snug">
              {lang === 'en'
                ? 'Connect Google Classroom to start chatting.'
                : 'เชื่อมต่อบัญชี Google Classroom เพื่อเริ่มแชท'}
            </span>
            <button
              type="button"
              onClick={() => login?.()}
              className="h-8 px-3.5 rounded-full bg-[#0084FF] hover:bg-[#0073E6] text-white text-xs font-medium shrink-0 transition-colors cursor-pointer"
            >
              {lang === 'en' ? 'Connect' : 'เชื่อมต่อ'}
            </button>
          </div>
        )}

        {/* Icebreaker Pills (IG DM Quick Replies when empty) */}
        {messages.length === 0 && (
          <div className="pt-2 space-y-2">
            <p className="text-[11px] text-center text-[var(--text-muted)]">
              {lang === 'en' ? 'Tap a topic or attach an assignment PDF/photo' : 'เลือกหัวข้อด้านล่าง หรือแนบรูปโจทย์ / ไฟล์ PDF ถามได้เลย'}
            </p>
            <div className="flex flex-col items-end gap-1.5 pt-1">
              {starterPrompts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSend(item.prompt)}
                  className="max-w-[88%] text-left px-3.5 py-2 rounded-[18px] bg-[#1D2230] hover:bg-[#262D3F] border border-white/[0.09] hover:border-[#0084FF]/50 text-[12.5px] text-[#E6EAF2] transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0084FF]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Chat Bubbles */}
        {messages.length > 0 && (
          <div className="space-y-1.5">
            {messages.map((msg, idx) => {
              const prevRole = idx > 0 ? messages[idx - 1].role : null;
              const nextRole = idx < messages.length - 1 ? messages[idx + 1].role : null;
              const isFirstInGroup = prevRole !== msg.role;
              const isLastInGroup = nextRole !== msg.role;

              if (msg.role === 'user') {
                const userRadius =
                  !isFirstInGroup && !isLastInGroup
                    ? 'rounded-[20px] rounded-tr-[5px] rounded-br-[5px]'
                    : !isFirstInGroup && isLastInGroup
                      ? 'rounded-[20px] rounded-tr-[5px] rounded-br-[6px]'
                      : 'rounded-[20px] rounded-br-[5px]';

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col items-end space-y-1 ${isFirstInGroup && idx > 0 ? 'pt-2' : ''}`}
                  >
                    {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap justify-end gap-1.5 max-w-[92%] min-w-0">
                        {msg.attachments.map((att) =>
                          att.isImage && att.previewUrl ? (
                            <img
                              key={att.id}
                              src={att.previewUrl}
                              alt={att.name}
                              className="max-h-36 rounded-2xl border border-white/15 object-cover"
                            />
                          ) : (
                            <div
                              key={att.id}
                              title={att.name}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#1D2230] border border-white/15 text-[11.5px] text-white max-w-full min-w-0"
                            >
                              <FileText size={13} strokeWidth={1.75} className="text-[#7CC4FA] shrink-0" />
                              <span className="truncate">{att.name}</span>
                            </div>
                          )
                        )}
                      </div>
                    )}

                    {msg.content && (
                      <div
                        className={`max-w-[78%] px-3.5 py-2 bg-[#0084FF] text-white text-[13.5px] leading-[1.45] whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${userRadius}`}
                      >
                        {msg.content}
                      </div>
                    )}

                    {msg.id === lastMessage?.id && !isLoading && (
                      <span className="text-[10.5px] text-[var(--text-muted)] mt-0.5 pr-1 select-none">
                        {lang === 'en' ? 'Sent' : 'ส่งแล้ว'}
                        {msg.createdAt ? ` · ${formatChatTime(msg.createdAt, lang)}` : ''}
                      </span>
                    )}
                  </div>
                );
              }

              const assistantRadius =
                !isFirstInGroup && !isLastInGroup
                  ? 'rounded-[20px] rounded-tl-[5px] rounded-bl-[5px]'
                  : !isFirstInGroup && isLastInGroup
                    ? 'rounded-[20px] rounded-tl-[5px] rounded-bl-[6px]'
                    : 'rounded-[20px] rounded-bl-[5px]';

              const isCopied = copiedMsgId === msg.id;
              const isSavedNote = savedNoteMsgId === msg.id;
              const isNotePickerOpen = notePickerMsgId === msg.id;
              const directAssignId = msg.targetAssignmentId || routeAssignmentId;
              const hasDirectAssign = Boolean(
                directAssignId &&
                  handleNotesChange &&
                  allSelectableAssignments.some((a) => String(a.id) === String(directAssignId))
              );
              const directCourse = !hasDirectAssign && handleAddCourseNote ? resolveTargetCourse(msg) : null;
              const canSaveNote = Boolean(
                hasDirectAssign || (handleAddCourseNote && allSelectableCourses.length > 0)
              );

              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 min-w-0 ${isFirstInGroup && idx > 0 ? 'pt-2' : ''}`}
                >
                  {isLastInGroup && !isLoading ? (
                    <AssistantAvatar size="sm" />
                  ) : (
                    <div className="w-7 shrink-0" aria-hidden="true" />
                  )}

                  <div className="flex-1 min-w-0 max-w-[84%] flex flex-col items-start">
                    <div
                      className={`max-w-full min-w-0 px-3.5 py-2.5 bg-[#222736] border border-white/[0.07] break-words [overflow-wrap:anywhere] overflow-hidden ${assistantRadius}`}
                    >
                      {Array.isArray(msg.fetchedFiles) && msg.fetchedFiles.length > 0 && (
                        <div className="mb-2 pb-1.5 border-b border-white/[0.08] flex items-center gap-1.5 min-w-0 max-w-full text-[11px] text-[#7CC4FA]">
                          <FileText size={12} strokeWidth={1.75} className="shrink-0" />
                          <span
                            className="truncate min-w-0 flex-1"
                            title={msg.fetchedFiles.join(', ')}
                          >
                            {lang === 'en' ? 'Read from: ' : 'อ่านจากไฟล์: '}
                            {msg.fetchedFiles.join(', ')}
                          </span>
                        </div>
                      )}
                      <FormattedAssistantReply content={msg.content} />
                    </div>

                    {/* Subtle IG DM Footer: Timestamp + Copy + Save to Course/Assignment Note */}
                    <div className="mt-1 pl-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 max-w-full">
                      {isLastInGroup && msg.createdAt && (
                        <span className="text-[10.5px] text-[var(--text-muted)] select-none">
                          {formatChatTime(msg.createdAt, lang)}
                        </span>
                      )}

                      <button
                        type="button"
                        data-testid={`assistant-copy-${msg.id}`}
                        onClick={() => handleCopyReply(msg.id, msg.content)}
                        className={`inline-flex items-center gap-1 text-[10.5px] font-medium transition-colors cursor-pointer ${
                          isCopied
                            ? 'text-emerald-400'
                            : 'text-[var(--text-muted)] hover:text-white'
                        }`}
                      >
                        {isCopied ? <Check size={11} strokeWidth={2} /> : <Copy size={11} strokeWidth={1.75} />}
                        <span>
                          {isCopied
                            ? lang === 'en'
                              ? 'Copied'
                              : 'คัดลอกแล้ว'
                            : lang === 'en'
                              ? 'Copy'
                              : 'คัดลอก'}
                        </span>
                      </button>

                      {canSaveNote && (
                        <button
                          type="button"
                          data-testid={`assistant-save-note-${msg.id}`}
                          onClick={() => handleTriggerSaveNote(msg)}
                          className={`inline-flex items-center gap-1 text-[10.5px] font-medium transition-colors cursor-pointer ${
                            isSavedNote
                              ? 'text-emerald-400'
                              : isNotePickerOpen
                                ? 'text-[#7CC4FA]'
                                : 'text-[var(--text-muted)] hover:text-white'
                          }`}
                        >
                          {isSavedNote ? (
                            <Check size={11} strokeWidth={2} />
                          ) : (
                            <BookmarkPlus size={11} strokeWidth={1.75} />
                          )}
                          <span>
                            {isSavedNote
                              ? lang === 'en'
                                ? 'Saved'
                                : 'บันทึกแล้ว'
                              : hasDirectAssign
                                ? lang === 'en'
                                  ? 'Save to Task'
                                  : 'เซฟลงโน้ตงานนี้'
                                : directCourse
                                  ? lang === 'en'
                                    ? 'Save to Course'
                                    : 'เซฟลงโน้ตวิชานี้'
                                  : lang === 'en'
                                    ? 'Save to Note'
                                    : 'เซฟลงโน้ต'}
                          </span>
                        </button>
                      )}
                    </div>

                    {isNotePickerOpen && (
                      <div
                        data-testid="save-note-picker"
                        className="mt-1.5 w-full rounded-xl bg-[#1A1F2C] border border-white/[0.12] p-2 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)] px-1">
                          <span>
                            {lang === 'en' ? 'Choose a course to save note:' : 'เลือกวิชาที่ต้องการบันทึกโน้ต:'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setNotePickerMsgId(null)}
                            className="hover:text-white cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </div>
                        <div className="max-h-40 overflow-y-auto space-y-0.5">
                          {allSelectableCourses.map((courseItem) => (
                            <button
                              key={courseItem.id || courseItem.name}
                              type="button"
                              onClick={() => handleSaveReplyToCourse(msg, courseItem)}
                              className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-white/[0.07] transition-colors cursor-pointer flex items-center justify-between gap-2 min-w-0"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span
                                  aria-hidden="true"
                                  className={`w-2 h-2 rounded-full shrink-0 ${getCourseDotClass(courseItem.color)}`}
                                />
                                <span className="text-[11.5px] text-white truncate">
                                  {courseItem.name}
                                </span>
                              </div>
                              {courseItem.code && (
                                <span className="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-[96px] shrink-0">
                                  {courseItem.code}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* IG / Messenger 3-Dot Typing Bubble */}
            {isLoading && (
              <div className="flex items-end gap-2 pt-1">
                <AssistantAvatar size="sm" />
                <div className="px-4 py-3 rounded-[20px] rounded-bl-[5px] bg-[#222736] border border-white/[0.07] flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#9AA3B5] dm-typing-dot" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#9AA3B5] dm-typing-dot" style={{ animationDelay: '160ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#9AA3B5] dm-typing-dot" style={{ animationDelay: '320ms' }} />
                </div>
                <button
                  type="button"
                  onClick={handleStopRequest}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-[var(--text-secondary)] hover:text-white cursor-pointer transition-colors"
                >
                  <Square size={10} strokeWidth={2} />
                  <span>{lang === 'en' ? 'Stop' : 'หยุด'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {needsDriveReconnect && (
          <div
            data-testid="drive-reconnect-banner"
            className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2.5"
          >
            <span className="leading-snug">
              {lang === 'en'
                ? 'Grant Google Drive read access once so AI can open Classroom files directly.'
                : 'กดเชื่อมต่อใหม่ 1 ครั้งเพื่อให้สิทธิ์ AI เปิดอ่านไฟล์แนบจาก Google Drive โดยตรง'}
            </span>
            <button
              type="button"
              onClick={() => {
                setNeedsDriveReconnect(false);
                login?.();
              }}
              className="h-7 px-3 rounded-full bg-amber-500 hover:bg-amber-400 text-black font-medium text-[11px] shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'en' ? 'Reconnect' : 'เชื่อมต่อสิทธิ์'}
            </button>
          </div>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
          >
            <AlertCircle size={15} strokeWidth={1.5} className="shrink-0 mt-0.5 text-rose-400" />
            <span className="leading-relaxed">{errorBanner}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* IG DM / Messenger Rounded-Pill Composer Bar with File/Image & Classroom Attachment */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="relative px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] bg-[#12151E] border-t border-white/[0.07] shrink-0 space-y-2"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/csv"
          onChange={handleFileInputChange}
          className="hidden"
          data-testid="assistant-file-input"
        />

        {pendingFiles.length > 0 && (
          <div
            data-testid="pending-attachments-tray"
            className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 px-1"
          >
            {pendingFiles.map((item) => (
              <div
                key={item.id}
                className="relative group shrink-0 rounded-xl bg-[#1E2330] border border-white/[0.14] overflow-hidden"
              >
                {item.isImage && item.previewUrl ? (
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    className="w-14 h-14 object-cover block"
                  />
                ) : (
                  <div className="h-14 px-3 flex items-center gap-2 max-w-[170px]">
                    <FileText size={16} strokeWidth={1.75} className="text-[#7CC4FA] shrink-0" />
                    <span className="text-xs text-white truncate">{item.name}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => handleRemovePendingFile(item.id)}
                  aria-label={lang === 'en' ? `Remove ${item.name}` : `ลบไฟล์ ${item.name}`}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 hover:bg-black text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={12} strokeWidth={2} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-1.5 rounded-[24px] bg-[#1E2330] border border-white/[0.10] focus-within:border-white/[0.22] pl-2 pr-1.5 py-1.5 transition-colors">
          <button
            type="button"
            disabled={isLoading || pendingFiles.length >= MAX_ATTACHMENTS}
            onClick={() => fileInputRef.current?.click()}
            title={
              lang === 'en'
                ? 'Attach image or PDF from device (or paste with Ctrl+V)'
                : 'แนบรูปภาพหรือไฟล์ PDF จากเครื่อง (หรือกด Ctrl+V วางรูปแคปหน้าจอ)'
            }
            aria-label={lang === 'en' ? 'Attach file or image' : 'แนบรูปภาพหรือไฟล์ PDF'}
            className="w-8 h-8 rounded-full hover:bg-white/10 disabled:opacity-35 text-[var(--text-secondary)] hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0084FF]"
          >
            <Paperclip size={16} strokeWidth={1.75} />
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            aria-label={
              lang === 'en'
                ? 'Ask Study Assistant'
                : 'พิมพ์คำถามถึงผู้ช่วยวางแผนการเรียน'
            }
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDownInput}
            onPaste={handlePasteInput}
            placeholder={
              lang === 'en'
                ? 'Message or paste image...'
                : 'ถามเกี่ยวกับการบ้าน ตารางเรียน หรือวันสอบ'
            }
            maxLength={4000}
            className="flex-1 max-h-28 min-h-[28px] bg-transparent text-base sm:text-[13.5px] text-white placeholder:text-[var(--text-muted)] resize-none py-1 focus:outline-none"
          />

          <button
            type="submit"
            disabled={!canSendNow}
            aria-label={lang === 'en' ? 'Send message' : 'ส่งข้อความ'}
            className="w-8 h-8 rounded-full bg-[#0084FF] hover:bg-[#0073E6] disabled:opacity-35 text-white flex items-center justify-center shrink-0 transition-all duration-150 active:scale-95 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <Send size={14} strokeWidth={2} className="translate-x-[0.5px]" />
          </button>
        </div>
      </form>
      </section>
    </>
  );
}
