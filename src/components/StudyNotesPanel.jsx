import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  BookOpen,
  Check,
  Copy,
  Edit2,
  Trash2,
  Plus,
  X,
  Search,
  List,
  CheckSquare,
  Heading2,
  Bold,
  Eye,
  PenLine,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { t } from '../utils/i18n';
import NoteMarkdownBody from './NoteMarkdownBody';
import { toggleMarkdownChecklistLine } from '../utils/noteMarkdown';

function matchesCourse(note, courseId, courseName) {
  if (!note) return false;
  if (courseId && note.courseId && String(note.courseId) === String(courseId)) return true;
  if (courseName && note.course && String(note.course).trim().toLowerCase() === String(courseName).trim().toLowerCase()) {
    return true;
  }
  return false;
}

function matchesScope(note, scopeType, scopeId, scopeTitle, courseId, courseName) {
  if (!note) return false;
  if (scopeType === 'resource' && scopeId && note.sourceResourceId && String(note.sourceResourceId) === String(scopeId)) {
    return true;
  }
  if (scopeType === 'assignment' && scopeId && note.sourceAssignmentId && String(note.sourceAssignmentId) === String(scopeId)) {
    return true;
  }
  if (
    scopeTitle &&
    note.sourceTitle &&
    matchesCourse(note, courseId, courseName) &&
    String(note.sourceTitle).trim().toLowerCase() === String(scopeTitle).trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

function formatShortDate(rawIso, lang) {
  if (!rawIso) return '';
  const d = new Date(rawIso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function CompactNoteCard({
  note,
  isCurrentScope = false,
  onUpdate,
  onDelete,
  lang = 'th',
  defaultExpanded = false,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(note.title || '');
  const [editContent, setEditContent] = useState(note.content || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isEn = lang === 'en';
  const isLong = String(note.content || '').length > 260;
  const visibleContent =
    isLong && !expanded ? `${String(note.content || '').slice(0, 260).trimEnd()}...` : note.content;
  const formattedDate = formatShortDate(note.updatedAt || note.createdAt, lang);

  const handleCopy = async () => {
    const text = note.title ? `${note.title}\n\n${note.content}` : note.content;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
      } catch {
        // Ignore clipboard errors
      }
    }
  };

  const handleToggleCheck = (lineIndex) => {
    if (!onUpdate) return;
    const updated = toggleMarkdownChecklistLine(note.content, lineIndex);
    if (updated !== note.content) {
      onUpdate(note.id, { content: updated });
    }
  };

  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!editContent.trim() || !onUpdate) return;
    onUpdate(note.id, {
      title: editTitle.trim() || (isEn ? 'Study Note' : 'โน้ตสรุปวิชา'),
      content: editContent.trim(),
    });
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <form
        onSubmit={handleSaveEdit}
        className="bg-[var(--app-bg)] border border-[var(--border-strong)] rounded-lg p-3 space-y-2.5"
      >
        <input
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          placeholder={isEn ? 'Note title' : 'หัวข้อโน้ต'}
          className="w-full h-8 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-2.5 text-xs font-medium text-[var(--text-heading)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        />
        <textarea
          rows={5}
          required
          value={editContent}
          onChange={(e) => setEditContent(e.target.value)}
          className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-lg p-2.5 text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] resize-y"
        />
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => {
              setEditTitle(note.title || '');
              setEditContent(note.content || '');
              setIsEditing(false);
            }}
            className="h-7 px-2.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            {isEn ? 'Cancel' : 'ยกเลิก'}
          </button>
          <button
            type="submit"
            className="h-7 px-3 rounded-lg text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white transition-colors cursor-pointer"
          >
            {isEn ? 'Save' : 'บันทึก'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <article
      className={`bg-[var(--app-bg)] border rounded-lg p-3 space-y-2 transition-colors ${
        isCurrentScope ? 'border-[var(--border-strong)]' : 'border-[var(--border)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={`px-1.5 py-0.5 rounded font-medium ${
                note.source === 'ai'
                  ? 'text-[var(--primary-bright)] bg-[var(--primary)]/12 border border-[var(--primary)]/25'
                  : 'text-[var(--text-secondary)] bg-[var(--surface)] border border-[var(--border)]'
              }`}
            >
              {note.source === 'ai' ? (isEn ? 'AI Summary' : 'สรุปจาก AI') : isEn ? 'Note' : 'โน้ต'}
            </span>
            {isCurrentScope && (
              <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--primary-bright)]" />
                <span>{isEn ? 'This item' : 'รายการนี้'}</span>
              </span>
            )}
            {formattedDate && (
              <span className="font-mono tabular-nums text-[var(--text-muted)]">{formattedDate}</span>
            )}
          </div>
          <h4 className="text-xs font-medium text-[var(--text-heading)] leading-snug break-words">
            {note.title || (isEn ? 'Study Note' : 'โน้ตสรุปวิชา')}
          </h4>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            title={isEn ? 'Copy note' : 'คัดลอกโน้ต'}
            aria-label={isEn ? 'Copy note' : 'คัดลอกโน้ต'}
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              copied
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            {copied ? <Check size={13} strokeWidth={1.8} /> : <Copy size={13} strokeWidth={1.5} />}
          </button>
          {onUpdate && (
            <button
              type="button"
              onClick={() => {
                setEditTitle(note.title || '');
                setEditContent(note.content || '');
                setIsEditing(true);
              }}
              title={isEn ? 'Edit note' : 'แก้ไขโน้ต'}
              aria-label={isEn ? 'Edit note' : 'แก้ไขโน้ต'}
              className="w-7 h-7 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Edit2 size={13} strokeWidth={1.5} />
            </button>
          )}
          {onDelete && (
            confirmDelete ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onDelete(note.id)}
                  className="h-7 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-medium cursor-pointer"
                >
                  {isEn ? 'Delete' : 'ลบ'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  aria-label={isEn ? 'Cancel' : 'ยกเลิก'}
                  className="w-6 h-7 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] flex items-center justify-center cursor-pointer"
                >
                  <X size={12} strokeWidth={1.5} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                title={isEn ? 'Delete note' : 'ลบโน้ต'}
                aria-label={isEn ? 'Delete note' : 'ลบโน้ต'}
                className="w-7 h-7 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/12 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Trash2 size={13} strokeWidth={1.5} />
              </button>
            )
          )}
        </div>
      </div>

      <div className="border-t border-[var(--border)] pt-2">
        <NoteMarkdownBody content={visibleContent} onToggleCheckbox={onUpdate ? handleToggleCheck : null} compact />
        {isLong && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary-bright)] hover:underline cursor-pointer"
          >
            {expanded ? (
              <>
                <ChevronUp size={12} strokeWidth={1.5} />
                <span>{isEn ? 'Show less' : 'ย่อข้อความ'}</span>
              </>
            ) : (
              <>
                <ChevronDown size={12} strokeWidth={1.5} />
                <span>{isEn ? 'Read full note' : 'อ่านทั้งหมด'}</span>
              </>
            )}
          </button>
        )}
      </div>
    </article>
  );
}

/**
 * Unified 2-way synced Study Notes panel for ResourceDetail and AssignmentDetail.
 * Syncs directly with the course's Notes tab (`courseNotes`) and Google Drive,
 * supports Markdown formatting + interactive checkboxes, and protects unsaved drafts from background sync.
 */
export default function StudyNotesPanel({
  scopeType = 'resource', // 'resource' | 'assignment'
  scopeId = '',
  scopeTitle = '',
  courseId = '',
  courseName = '',
  courseCode = '',
  courseNotes = [],
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  legacyAssignmentNote = '',
  onLegacyAssignmentNotesChange = null,
  lang = 'th',
}) {
  const isEn = lang === 'en';
  const [activeTab, setActiveTab] = useState('scoped'); // 'scoped' | 'course'
  const [editorMode, setEditorMode] = useState('write'); // 'write' | 'preview'
  const [courseSearch, setCourseSearch] = useState('');
  const [isCreatingCourseNote, setIsCreatingCourseNote] = useState(false);
  const [newCourseNoteTitle, setNewCourseNoteTitle] = useState('');
  const [newCourseNoteContent, setNewCourseNoteContent] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);

  const courseNotesList = useMemo(
    () => (Array.isArray(courseNotes) ? courseNotes.filter((n) => matchesCourse(n, courseId, courseName)) : []),
    [courseNotes, courseId, courseName]
  );

  const scopedNotes = useMemo(
    () => courseNotesList.filter((n) => matchesScope(n, scopeType, scopeId, scopeTitle, courseId, courseName)),
    [courseNotesList, scopeType, scopeId, scopeTitle, courseId, courseName]
  );

  // Primary manual note bound directly to this post/task (synced into courseNotes)
  const primaryScopedNote = useMemo(
    () =>
      scopedNotes.find(
        (n) =>
          n.source !== 'ai' &&
          ((scopeType === 'resource' && String(n.sourceResourceId || '') === String(scopeId)) ||
            (scopeType === 'assignment' && String(n.sourceAssignmentId || '') === String(scopeId)))
      ) || null,
    [scopedNotes, scopeType, scopeId]
  );

  // Additional linked notes (AI summaries saved for this post/task, or extra notes matching its title)
  const linkedExtraNotes = useMemo(
    () => scopedNotes.filter((n) => !primaryScopedNote || n.id !== primaryScopedNote.id),
    [scopedNotes, primaryScopedNote]
  );

  const authoritativeContent = primaryScopedNote?.content ?? legacyAssignmentNote ?? '';

  const [draft, setDraft] = useState(authoritativeContent);
  const [isDirty, setIsDirty] = useState(false);
  const isDirtyRef = useRef(false);
  const draftRef = useRef(draft);
  const lastScopeKeyRef = useRef(`${scopeType}:${scopeId}`);
  const textareaRef = useRef(null);
  const saveTimerRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const flashSaved = useCallback(() => {
    setSavedNotice(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSavedNotice(false), 2200);
  }, []);

  const persistPrimaryDraft = useCallback(
    (rawValue) => {
      const nextValue = String(rawValue ?? '');
      const trimmed = nextValue.trim();

      if (scopeType === 'assignment' && onLegacyAssignmentNotesChange) {
        onLegacyAssignmentNotesChange(scopeId, nextValue);
      }

      if (primaryScopedNote) {
        if (nextValue !== (primaryScopedNote.content || '')) {
          if (!trimmed && onDeleteNote) {
            onDeleteNote(primaryScopedNote.id);
          } else if (onUpdateNote) {
            onUpdateNote(primaryScopedNote.id, { content: nextValue });
          }
          flashSaved();
        }
      } else if (trimmed && onAddNote) {
        onAddNote({
          courseId: courseId || '',
          course: courseName || '',
          courseCode: courseCode || '',
          title: scopeTitle || (isEn ? 'Study Note' : 'โน้ตสรุป'),
          content: nextValue,
          source: 'manual',
          sourceTitle: scopeTitle || '',
          ...(scopeType === 'resource' ? { sourceResourceId: String(scopeId) } : {}),
          ...(scopeType === 'assignment' ? { sourceAssignmentId: String(scopeId) } : {}),
        });
        flashSaved();
      } else if (scopeType === 'assignment' && nextValue !== (legacyAssignmentNote || '')) {
        flashSaved();
      }
    },
    [
      scopeType,
      scopeId,
      scopeTitle,
      courseId,
      courseName,
      courseCode,
      primaryScopedNote,
      legacyAssignmentNote,
      onAddNote,
      onUpdateNote,
      onDeleteNote,
      onLegacyAssignmentNotesChange,
      flashSaved,
      isEn,
    ]
  );

  const persistRef = useRef(persistPrimaryDraft);
  useEffect(() => {
    persistRef.current = persistPrimaryDraft;
  }, [persistPrimaryDraft]);

  // Reset local editor cleanly when switching between different posts/assignments
  useEffect(() => {
    const scopeKey = `${scopeType}:${scopeId}`;
    if (lastScopeKeyRef.current !== scopeKey) {
      lastScopeKeyRef.current = scopeKey;
      isDirtyRef.current = false;
      setIsDirty(false);
      setDraft(authoritativeContent);
      setEditorMode('write');
    }
  }, [scopeType, scopeId, authoritativeContent]);

  // Hydrate from background sync ONLY when the user has no unsaved local typing
  useEffect(() => {
    if (!isDirtyRef.current) {
      setDraft(authoritativeContent);
    }
  }, [authoritativeContent]);

  // Flush unsaved draft on unmount or route switch
  useEffect(() => {
    return () => {
      if (isDirtyRef.current) {
        isDirtyRef.current = false;
        persistRef.current(draftRef.current);
      }
    };
  }, [scopeType, scopeId]);

  const commitDraft = () => {
    isDirtyRef.current = false;
    setIsDirty(false);
    persistPrimaryDraft(draftRef.current);
  };

  const applySnippet = (type) => {
    const el = textareaRef.current;
    const current = draft;
    const start = el ? el.selectionStart : current.length;
    const end = el ? el.selectionEnd : current.length;
    const selected = current.slice(start, end);
    const needsLeadingNewline = start > 0 && current[start - 1] !== '\n';
    const prefixNl = needsLeadingNewline ? '\n' : '';

    let inserted = '';
    let cursorOffset = 0;

    if (type === 'heading') {
      inserted = `${prefixNl}## ${selected || (isEn ? 'Section' : 'หัวข้อ')}`;
      cursorOffset = inserted.length;
    } else if (type === 'bold') {
      const inner = selected || (isEn ? 'key point' : 'ประเด็นสำคัญ');
      inserted = `**${inner}**`;
      cursorOffset = inserted.length;
    } else if (type === 'bullet') {
      inserted = `${prefixNl}- ${selected}`;
      cursorOffset = inserted.length;
    } else if (type === 'checklist') {
      inserted = `${prefixNl}- [ ] ${selected}`;
      cursorOffset = inserted.length;
    }

    const next = `${current.slice(0, start)}${inserted}${current.slice(end)}`;
    isDirtyRef.current = true;
    setIsDirty(true);
    setDraft(next);
    setEditorMode('write');

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const pos = start + cursorOffset;
        textareaRef.current.setSelectionRange(pos, pos);
      }
    });
  };

  const handleTogglePrimaryCheckbox = (lineIndex) => {
    const next = toggleMarkdownChecklistLine(draft, lineIndex);
    if (next === draft) return;
    setDraft(next);
    draftRef.current = next;
    isDirtyRef.current = false;
    setIsDirty(false);
    persistPrimaryDraft(next);
  };

  const handleCopyDraft = async () => {
    if (!draft.trim() || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(draft);
      setCopiedDraft(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedDraft(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleCreateCourseNote = (e) => {
    e.preventDefault();
    if (!newCourseNoteContent.trim() || !onAddNote) return;
    onAddNote({
      courseId: courseId || '',
      course: courseName || '',
      courseCode: courseCode || '',
      title: newCourseNoteTitle.trim() || (isEn ? 'Study Note' : 'โน้ตสรุปวิชา'),
      content: newCourseNoteContent.trim(),
      source: 'manual',
    });
    setNewCourseNoteTitle('');
    setNewCourseNoteContent('');
    setIsCreatingCourseNote(false);
    flashSaved();
  };

  const filteredCourseNotes = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courseNotesList;
    return courseNotesList.filter(
      (n) =>
        String(n.title || '').toLowerCase().includes(q) ||
        String(n.content || '').toLowerCase().includes(q) ||
        String(n.sourceTitle || '').toLowerCase().includes(q)
    );
  }, [courseNotesList, courseSearch]);

  const scopedCount = (draft.trim() ? 1 : 0) + linkedExtraNotes.length;
  const courseNotesHref = courseName
    ? `/courses?selected=${encodeURIComponent(courseName)}&tab=notes`
    : '/courses';

  return (
    <aside
      data-testid="study-notes-panel"
      className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 flex flex-col justify-between gap-4 h-full min-w-0"
    >
      <div className="space-y-4 min-w-0">
        {/* Panel Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileText size={15} strokeWidth={1.5} className="text-[var(--text-muted)] shrink-0" />
            <h3 className="text-[13px] font-medium text-[var(--text-heading)] truncate">
              {scopeType === 'resource'
                ? isEn
                  ? 'Study Notes'
                  : 'โน้ตสรุปบทเรียน'
                : t('workspaceHeader', lang)}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {savedNotice ? (
              <span
                data-testid="study-notes-saved"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400"
              >
                <Check size={12} strokeWidth={1.8} />
                <span>{isEn ? 'Synced' : 'ซิงก์แล้ว'}</span>
              </span>
            ) : isDirty ? (
              <button
                type="button"
                onClick={commitDraft}
                className="h-6 px-2.5 rounded-md text-[11px] font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white transition-colors cursor-pointer"
              >
                {isEn ? 'Save' : 'บันทึก'}
              </button>
            ) : null}
          </div>
        </div>

        {/* Segmented Scope Tabs: This Post/Task vs All Course Notes */}
        <div
          role="tablist"
          aria-label={isEn ? 'Notes scope' : 'ขอบเขตโน้ต'}
          className="grid grid-cols-2 gap-1 p-1 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg"
        >
          <button
            type="button"
            role="tab"
            data-testid="notes-tab-scoped"
            aria-selected={activeTab === 'scoped'}
            onClick={() => setActiveTab('scoped')}
            className={`h-8 px-2.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'scoped'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-heading)] border border-[var(--border-strong)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            <span className="truncate">
              {scopeType === 'resource'
                ? isEn
                  ? 'This Post'
                  : 'โพสต์นี้'
                : isEn
                  ? 'This Task'
                  : 'งานนี้'}
            </span>
            {scopedCount > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                {scopedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            data-testid="notes-tab-course"
            aria-selected={activeTab === 'course'}
            onClick={() => setActiveTab('course')}
            className={`h-8 px-2.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'course'
                ? 'bg-[var(--surface-elevated)] text-[var(--text-heading)] border border-[var(--border-strong)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            <span className="truncate">{isEn ? 'Course Notes' : 'โน้ตวิชา'}</span>
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
              {courseNotesList.length}
            </span>
          </button>
        </div>

        {/* TAB 1: Scoped Notes for This Post / Assignment */}
        {activeTab === 'scoped' && (
          <div className="space-y-4 min-w-0">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--app-bg)] overflow-hidden">
              {/* Quiet Formatting Toolbar + Write/Preview Toggle */}
              <div className="px-2.5 py-2 border-b border-[var(--border)] flex items-center justify-between gap-2 bg-[var(--surface)]/50">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => applySnippet('heading')}
                    title={isEn ? 'Heading' : 'หัวข้อ'}
                    aria-label={isEn ? 'Insert heading' : 'แทรกหัวข้อ'}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    <Heading2 size={14} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => applySnippet('bold')}
                    title={isEn ? 'Bold' : 'ตัวหนา'}
                    aria-label={isEn ? 'Insert bold text' : 'แทรกตัวหนา'}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    <Bold size={13} strokeWidth={1.7} />
                  </button>
                  <button
                    type="button"
                    onClick={() => applySnippet('bullet')}
                    title={isEn ? 'Bullet list' : 'รายการ'}
                    aria-label={isEn ? 'Insert bullet list' : 'แทรกรายการ'}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    <List size={14} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => applySnippet('checklist')}
                    title={isEn ? 'Checklist item' : 'เช็กลิสต์'}
                    aria-label={isEn ? 'Insert checklist item' : 'แทรกเช็กลิสต์'}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    <CheckSquare size={13} strokeWidth={1.5} />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {draft.trim() && (
                    <button
                      type="button"
                      onClick={handleCopyDraft}
                      title={isEn ? 'Copy note' : 'คัดลอกโน้ต'}
                      aria-label={isEn ? 'Copy note' : 'คัดลอกโน้ต'}
                      className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                        copiedDraft
                          ? 'text-emerald-400 bg-emerald-500/12'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      {copiedDraft ? <Check size={13} strokeWidth={1.8} /> : <Copy size={13} strokeWidth={1.5} />}
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="notes-toggle-preview"
                    onClick={() => {
                      if (editorMode === 'write' && isDirtyRef.current) {
                        commitDraft();
                      }
                      setEditorMode((prev) => (prev === 'write' ? 'preview' : 'write'));
                    }}
                    className="h-7 px-2 rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {editorMode === 'write' ? (
                      <>
                        <Eye size={12} strokeWidth={1.5} />
                        <span>{isEn ? 'Preview' : 'ดูตัวอย่าง'}</span>
                      </>
                    ) : (
                      <>
                        <PenLine size={12} strokeWidth={1.5} />
                        <span>{isEn ? 'Edit' : 'แก้ไข'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {editorMode === 'write' ? (
                <textarea
                  ref={textareaRef}
                  aria-label={t('workspaceHeader', lang)}
                  value={draft}
                  onChange={(e) => {
                    isDirtyRef.current = true;
                    setIsDirty(true);
                    setDraft(e.target.value);
                  }}
                  onBlur={() => {
                    if (isDirtyRef.current) {
                      commitDraft();
                    }
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      commitDraft();
                    }
                  }}
                  rows={11}
                  placeholder={
                    scopeType === 'resource'
                      ? isEn
                        ? 'Jot down key lecture takeaways, formulas, or questions...\n\n- [ ] Review slide deck\n- [ ] Summarize key terms'
                        : 'จดสรุปเนื้อหาสำคัญ สูตร หรือคำถามจากบทเรียนนี้...\n\n- [ ] ทบทวนสไลด์\n- [ ] สรุปหัวข้อสำคัญ'
                      : t('workspacePlaceholder', lang)
                  }
                  className="w-full bg-transparent px-3.5 py-3 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-y leading-relaxed"
                />
              ) : (
                <div
                  data-testid="notes-preview-pane"
                  className="px-3.5 py-3 min-h-[220px]"
                >
                  {draft.trim() ? (
                    <NoteMarkdownBody content={draft} onToggleCheckbox={handleTogglePrimaryCheckbox} />
                  ) : (
                    <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                      {isEn ? 'Nothing written yet. Switch to Edit to start taking notes.' : 'ยังไม่มีข้อความ กด "แก้ไข" เพื่อเริ่มจดโน้ต'}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Linked AI Summaries & Extra Notes for this specific Post/Task */}
            {linkedExtraNotes.length > 0 && (
              <div className="space-y-2.5 pt-1" data-testid="linked-extra-notes">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {isEn ? 'Linked Summaries & Notes' : 'โน้ตและสรุปจาก AI ที่เชื่อมกับโพสต์นี้'}
                  </span>
                  <span className="font-mono tabular-nums">{linkedExtraNotes.length}</span>
                </div>
                <div className="space-y-2.5">
                  {linkedExtraNotes.map((note) => (
                    <CompactNoteCard
                      key={note.id}
                      note={note}
                      isCurrentScope
                      onUpdate={onUpdateNote}
                      onDelete={onDeleteNote}
                      lang={lang}
                      defaultExpanded={linkedExtraNotes.length === 1}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: All Course Notes */}
        {activeTab === 'course' && (
          <div className="space-y-3 min-w-0" data-testid="panel-course-notes-list">
            <div className="flex items-center gap-2">
              {courseNotesList.length > 1 && (
                <div className="relative flex-1 min-w-0">
                  <Search
                    size={13}
                    strokeWidth={1.5}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    type="text"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder={isEn ? 'Filter notes' : 'ค้นหาโน้ต'}
                    className="w-full h-8 pl-8 pr-2.5 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  />
                </div>
              )}

              {onAddNote && !isCreatingCourseNote && (
                <button
                  type="button"
                  data-testid="panel-add-course-note-btn"
                  onClick={() => setIsCreatingCourseNote(true)}
                  className="h-8 px-2.5 rounded-lg text-xs font-medium bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-[var(--text-heading)] border border-[var(--border)] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ml-auto"
                >
                  <Plus size={13} strokeWidth={1.5} />
                  <span>{isEn ? 'New Note' : 'เพิ่มโน้ต'}</span>
                </button>
              )}
            </div>

            {isCreatingCourseNote && (
              <form
                onSubmit={handleCreateCourseNote}
                className="bg-[var(--app-bg)] border border-[var(--border-strong)] rounded-lg p-3 space-y-2.5"
              >
                <input
                  type="text"
                  value={newCourseNoteTitle}
                  onChange={(e) => setNewCourseNoteTitle(e.target.value)}
                  placeholder={isEn ? 'Note title' : 'หัวข้อโน้ต'}
                  className="w-full h-8 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-2.5 text-xs text-[var(--text-heading)] placeholder-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                />
                <textarea
                  rows={4}
                  required
                  value={newCourseNoteContent}
                  onChange={(e) => setNewCourseNoteContent(e.target.value)}
                  placeholder={isEn ? 'Write a course note...' : 'พิมพ์โน้ตสำหรับวิชานี้...'}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-lg p-2.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] resize-y"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreatingCourseNote(false);
                      setNewCourseNoteTitle('');
                      setNewCourseNoteContent('');
                    }}
                    className="h-7 px-2.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-heading)] cursor-pointer"
                  >
                    {isEn ? 'Cancel' : 'ยกเลิก'}
                  </button>
                  <button
                    type="submit"
                    className="h-7 px-3 rounded-lg text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white cursor-pointer"
                  >
                    {isEn ? 'Save' : 'บันทึก'}
                  </button>
                </div>
              </form>
            )}

            {filteredCourseNotes.length > 0 ? (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-0.5">
                {filteredCourseNotes.map((note) => (
                  <CompactNoteCard
                    key={note.id}
                    note={note}
                    isCurrentScope={matchesScope(note, scopeType, scopeId, scopeTitle, courseId, courseName)}
                    onUpdate={onUpdateNote}
                    onDelete={onDeleteNote}
                    lang={lang}
                  />
                ))}
              </div>
            ) : (
              <div className="border border-dashed border-[var(--border)] rounded-lg py-8 px-4 text-center space-y-1.5">
                <FileText size={18} strokeWidth={1.5} className="text-[var(--text-muted)] mx-auto" />
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  {courseSearch.trim()
                    ? isEn
                      ? 'No matching notes'
                      : 'ไม่พบโน้ตที่ตรงกับคำค้นหา'
                    : isEn
                      ? 'No notes in this course yet'
                      : 'ยังไม่มีโน้ตในวิชานี้'}
                </p>
                {!courseSearch.trim() && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isEn
                      ? 'Notes saved here or from Ask AI stay synced across the course.'
                      : 'โน้ตที่จดตรงนี้หรือเซฟจากแชท AI จะซิงก์รวมในแท็บโน้ตของวิชานี้ทันที'}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quiet Sync Ledger Footer */}
      <div className="border-t border-[var(--border)] pt-3.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5 truncate">
          <BookOpen size={12} strokeWidth={1.5} className="shrink-0" />
          <span className="truncate">
            {isEn ? 'Synced with Course Notes & Drive' : 'ซิงก์กับโน้ตวิชาและ Google Drive'}
          </span>
        </span>
        {courseName && (
          <Link
            to={courseNotesHref}
            className="inline-flex items-center gap-0.5 font-medium text-[var(--primary-bright)] hover:underline shrink-0"
          >
            <span>{isEn ? 'Open tab' : 'เปิดแท็บโน้ต'}</span>
            <ArrowUpRight size={12} strokeWidth={1.5} />
          </Link>
        )}
      </div>
    </aside>
  );
}
