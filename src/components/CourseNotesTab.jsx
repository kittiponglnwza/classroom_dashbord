import { useState, useRef, useEffect } from 'react';
import {
  Plus,
  FileText,
  Copy,
  Check,
  Edit2,
  Trash2,
  X,
  Calendar,
} from 'lucide-react';

function renderInlineMarkdown(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-medium text-[var(--text-heading)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-[var(--app-bg)] border border-[var(--border)] font-mono text-[11.5px] text-[var(--primary-bright)] break-words"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-[var(--text-secondary)]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

function FormattedNoteBody({ content }) {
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
    <div className="space-y-2 text-[13px] leading-relaxed text-[var(--text-primary)] min-w-0 break-words [overflow-wrap:anywhere]">
      {blocks.map((block) => {
        if (block.type === 'heading') {
          return (
            <h5 key={block.key} className="text-[13.5px] font-medium text-[var(--text-heading)] pt-0.5">
              {renderInlineMarkdown(block.text)}
            </h5>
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
                <li key={i}>{renderInlineMarkdown(item)}</li>
              ))}
            </ListTag>
          );
        }
        return <p key={block.key}>{renderInlineMarkdown(block.text)}</p>;
      })}
    </div>
  );
}

function CourseNoteCard({ note, onUpdate, onDelete, lang }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(note.title || '');
  const [editContent, setEditContent] = useState(note.content || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const rawTimestamp = note.updatedAt || note.createdAt || '';
  const formattedDate = rawTimestamp
    ? new Date(rawTimestamp).toLocaleDateString(
        lang === 'en' ? 'en-US' : 'th-TH',
        { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }
      )
    : '';

  const isLong = String(note.content || '').length > 520;
  const visibleContent =
    isLong && !isExpanded ? `${String(note.content || '').slice(0, 520).trimEnd()}...` : note.content;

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

  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!editContent.trim()) return;
    onUpdate?.(note.id, {
      title: editTitle.trim() || (lang === 'en' ? 'Untitled Note' : 'โน้ตไม่มีชื่อ'),
      content: editContent.trim(),
    });
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <form
        onSubmit={handleSaveEdit}
        className="bg-[var(--surface)] border border-[var(--border-strong)] rounded-xl p-4 space-y-3"
      >
        <input
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          placeholder={lang === 'en' ? 'Note title' : 'หัวข้อโน้ต'}
          className="w-full h-9 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 text-xs font-medium text-[var(--text-heading)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        />
        <textarea
          rows={7}
          required
          value={editContent}
          onChange={(e) => setEditContent(e.target.value)}
          className="w-full bg-[var(--app-bg)] border border-[var(--border)] rounded-lg p-3 text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] resize-y"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setEditTitle(note.title || '');
              setEditContent(note.content || '');
              setIsEditing(false);
            }}
            className="px-3 h-8 rounded-lg text-xs text-[var(--text-secondary)] hover:text-white hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            {lang === 'en' ? 'Cancel' : 'ยกเลิก'}
          </button>
          <button
            type="submit"
            className="px-3.5 h-8 rounded-lg text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white cursor-pointer"
          >
            {lang === 'en' ? 'Save' : 'บันทึก'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <article className="bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3 transition-colors">
      <div className="space-y-3 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {note.source === 'ai' ? (
                <span className="px-2 py-0.5 rounded text-[11px] font-medium text-[var(--primary-bright)] bg-[var(--primary)]/15 border border-[var(--primary)]/30">
                  {lang === 'en' ? 'AI Summary' : 'สรุปจาก AI'}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[11px] font-medium text-[var(--text-secondary)] bg-[var(--app-bg)] border border-[var(--border)]">
                  {lang === 'en' ? 'Study Note' : 'โน้ตส่วนตัว'}
                </span>
              )}
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] inline-flex items-center gap-1">
                <Calendar size={11} strokeWidth={1.5} />
                {formattedDate}
              </span>
            </div>
            <h4 className="text-sm font-medium text-[var(--text-heading)] leading-snug break-words">
              {note.title || (lang === 'en' ? 'Course Summary' : 'โน้ตสรุปวิชา')}
            </h4>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              title={lang === 'en' ? 'Copy note' : 'คัดลอกโน้ต'}
              aria-label={lang === 'en' ? 'Copy note' : 'คัดลอกโน้ต'}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                copied
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'text-[var(--text-muted)] hover:text-white hover:bg-[var(--surface-hover)]'
              }`}
            >
              {copied ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.6} />}
            </button>

            <button
              type="button"
              onClick={() => {
                setEditTitle(note.title || '');
                setEditContent(note.content || '');
                setIsEditing(true);
              }}
              title={lang === 'en' ? 'Edit note' : 'แก้ไขโน้ต'}
              aria-label={lang === 'en' ? 'Edit note' : 'แก้ไขโน้ต'}
              className="w-7 h-7 rounded-lg text-[var(--text-muted)] hover:text-white hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Edit2 size={13} strokeWidth={1.6} />
            </button>

            {confirmDelete ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onDelete?.(note.id)}
                  className="h-7 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-medium cursor-pointer"
                >
                  {lang === 'en' ? 'Delete' : 'ยืนยัน'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  aria-label={lang === 'en' ? 'Cancel delete' : 'ยกเลิกการลบ'}
                  className="w-7 h-7 rounded-lg text-[var(--text-muted)] hover:text-white hover:bg-[var(--surface-hover)] flex items-center justify-center cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                title={lang === 'en' ? 'Delete note' : 'ลบโน้ต'}
                aria-label={lang === 'en' ? 'Delete note' : 'ลบโน้ต'}
                className="w-7 h-7 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/12 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Trash2 size={13} strokeWidth={1.6} />
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--border)] pt-3">
          <FormattedNoteBody content={visibleContent} />
          {isLong && (
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="mt-2 text-xs font-medium text-[var(--primary-bright)] hover:underline cursor-pointer"
            >
              {isExpanded
                ? lang === 'en'
                  ? 'Show less'
                  : 'ย่อข้อความ'
                : lang === 'en'
                  ? 'Read full note'
                  : 'อ่านทั้งหมด'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export default function CourseNotesTab({
  course,
  notes = [],
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  lang = 'th',
  viewMode = 'grid',
}) {
  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');

  const handleCreate = (e) => {
    e.preventDefault();
    if (!newContent.trim() || !onAddNote) return;
    onAddNote({
      courseId: course?.id || '',
      course: course?.name || '',
      courseCode: course?.code || '',
      title: newTitle.trim() || (lang === 'en' ? 'Study Note' : 'โน้ตสรุปวิชา'),
      content: newContent.trim(),
      source: 'manual',
    });
    setNewTitle('');
    setNewContent('');
    setIsCreating(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-secondary)]">
          {lang === 'en'
            ? 'Saved AI summaries and personal lecture notes for this course (synced with Google Drive).'
            : 'โน้ตสรุปบทเรียนและสรุปจาก AI ของวิชานี้ (ซิงค์ข้ามเครื่องผ่าน Google Drive อัตโนมัติ)'}
        </p>

        {!isCreating && (
          <button
            type="button"
            data-testid="add-course-note-btn"
            onClick={() => setIsCreating(true)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white transition-colors cursor-pointer shrink-0"
          >
            <Plus size={14} strokeWidth={1.75} />
            <span>{lang === 'en' ? 'New Note' : 'เพิ่มโน้ตใหม่'}</span>
          </button>
        )}
      </div>

      {isCreating && (
        <form
          onSubmit={handleCreate}
          className="bg-[var(--surface)] border border-[var(--border-strong)] rounded-xl p-4 space-y-3"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={lang === 'en' ? 'Title (e.g. Week 1 Summary, Midterm formulas)' : 'หัวข้อโน้ต (เช่น สรุปบทที่ 1, สูตรสอบกลางภาค)'}
            className="w-full h-9 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3 text-xs text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          />
          <textarea
            rows={5}
            required
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder={lang === 'en' ? 'Write your notes here...' : 'พิมพ์สรุปหรือโน้ตที่ต้องการเก็บไว้...'}
            className="w-full bg-[var(--app-bg)] border border-[var(--border)] rounded-lg p-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] resize-y"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setIsCreating(false);
                setNewTitle('');
                setNewContent('');
              }}
              className="px-3 h-8 rounded-lg text-xs text-[var(--text-secondary)] hover:text-white hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              {lang === 'en' ? 'Cancel' : 'ยกเลิก'}
            </button>
            <button
              type="submit"
              className="px-4 h-8 rounded-lg text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white cursor-pointer"
            >
              {lang === 'en' ? 'Save Note' : 'บันทึกโน้ต'}
            </button>
          </div>
        </form>
      )}

      {notes.length > 0 ? (
        <div className={viewMode === 'grid' ? 'grid grid-cols-1 lg:grid-cols-2 gap-4' : 'flex flex-col gap-3'}>
          {notes.map((note) => (
            <CourseNoteCard
              key={note.id}
              note={note}
              onUpdate={onUpdateNote}
              onDelete={onDeleteNote}
              lang={lang}
            />
          ))}
        </div>
      ) : (
        <div className="bg-[var(--surface)] border border-[var(--border)] border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center text-[var(--text-secondary)] text-xs gap-2.5">
          <FileText size={24} strokeWidth={1.5} className="text-[var(--text-muted)]" />
          <p className="font-medium text-[var(--text-primary)]">
            {lang === 'en' ? 'No notes saved for this course yet' : 'ยังไม่มีโน้ตสรุปสำหรับวิชานี้'}
          </p>
          <p className="text-[11.5px] text-[var(--text-muted)] max-w-md">
            {lang === 'en'
              ? 'Click "Ask AI" on any lecture slide or PDF and tap "Save to Note", or add your own study notes here.'
              : 'ลองกด "ถาม AI" ที่ไฟล์สไลด์หรือ PDF ของวิชานี้แล้วกด "เซฟลงโน้ต" หรือกด "เพิ่มโน้ตใหม่" เพื่อเริ่มจดได้เลย'}
          </p>
        </div>
      )}
    </div>
  );
}
