import { ExternalLink, FileText, MessageCircle } from 'lucide-react';
import { sanitizeExternalUrl } from '../utils/sanitize';
import { extractDriveFileId } from '../services/ClassroomService';

export default function AttachmentRow({
  attachment,
  course = '',
  courseId = '',
  sourceTitle = '',
  sourceKind = 'resource',
  assignmentId = '',
  resourceId = '',
  lang = 'th',
  testIdPrefix = 'attachment',
  index = 0,
}) {
  if (!attachment) return null;

  const safeLink = sanitizeExternalUrl(attachment.link);
  const resolvedDriveId = attachment.driveFileId || extractDriveFileId(safeLink);
  const typeLabel = attachment.size || attachment.type || (resolvedDriveId ? 'Google Drive File' : 'External Link');
  const isVideo = String(typeLabel).toLowerCase() === 'video';
  const canAskAi = Boolean(resolvedDriveId || (safeLink && !isVideo));

  const handleAskAi = () => {
    if (typeof window === 'undefined') return;
    const isAssignment = sourceKind === 'assignment';
    const isSubmission = sourceKind === 'submission';
    const prompt =
      lang === 'en'
        ? isSubmission
          ? 'Review my submitted work in this file, summarize what I submitted, and suggest any improvements.'
          : isAssignment
            ? 'Summarize this assignment and what I need to do.'
            : 'Summarize the key points from this file.'
        : isSubmission
          ? 'ช่วยตรวจงานที่ฉันส่งในไฟล์นี้ สรุปสิ่งที่ส่ง และแนะนำจุดที่ปรับปรุงได้หน่อย'
          : isAssignment
            ? 'สรุปโจทย์และสิ่งที่ต้องทำจากไฟล์นี้ให้หน่อย'
            : 'สรุปเนื้อหาสำคัญจากไฟล์นี้ให้หน่อย';

    window.dispatchEvent(
      new CustomEvent('classroom_hub_open_assistant', {
        detail: {
          prompt,
          assignmentId: assignmentId ? String(assignmentId) : '',
          resourceId: resourceId ? String(resourceId) : '',
          courseId: courseId ? String(courseId) : '',
          course,
          driveFile: {
            name: attachment.name,
            link: safeLink || '',
            driveFileId: resolvedDriveId || '',
            course,
            courseId: courseId ? String(courseId) : '',
            resourceId: resourceId ? String(resourceId) : '',
            sourceTitle,
          },
        },
      })
    );
  };

  if (!safeLink) {
    return (
      <div className="bg-[var(--app-bg)] border border-[var(--border)] rounded-xl px-3 py-2.5 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center shrink-0 text-[var(--text-muted)]">
          <FileText size={14} strokeWidth={1.6} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-[var(--text-primary)] truncate" title={attachment.name}>
            {attachment.name}
          </p>
          <p className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">{typeLabel}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[var(--app-bg)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-xl overflow-hidden flex items-stretch transition-colors">
      <a
        href={safeLink}
        target="_blank"
        rel="noopener noreferrer"
        className="flex-1 min-w-0 min-h-11 flex items-center gap-2.5 px-3 py-2.5 hover:bg-[var(--surface-hover)]/60 transition-colors group/file focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]"
      >
        <div className="w-8 h-8 rounded-lg bg-[var(--surface)] border border-[var(--border)] group-hover/file:border-[var(--primary)]/40 flex items-center justify-center shrink-0 text-[var(--primary-bright)] transition-colors">
          {resolvedDriveId ? (
            <FileText size={14} strokeWidth={1.6} />
          ) : (
            <ExternalLink size={14} strokeWidth={1.6} />
          )}
        </div>
        <div className="min-w-0 flex-1 text-left">
          <p
            className="text-xs font-medium text-[var(--text-heading)] group-hover/file:text-[var(--primary-bright)] truncate transition-colors leading-snug"
            title={attachment.name}
          >
            {attachment.name}
          </p>
          <div className="flex items-center gap-1 text-[11px] font-mono text-[var(--text-muted)] mt-0.5 min-w-0">
            <span className="truncate">{typeLabel}</span>
            <ExternalLink
              size={10}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 opacity-60 group-hover/file:opacity-100 group-hover/file:text-[var(--primary-bright)] transition-opacity"
            />
          </div>
        </div>
      </a>

      {canAskAi && (
        <button
          type="button"
          data-testid={`${testIdPrefix}-ask-ai-${index}`}
          onClick={handleAskAi}
          title={
            lang === 'en'
              ? 'Open in Study Assistant to read & summarize this file'
              : 'เปิดให้ผู้ช่วย AI อ่านและสรุปไฟล์นี้ทันที'
          }
          aria-label={
            lang === 'en'
              ? `Ask AI to read ${attachment.name}`
              : `ให้ AI อ่านไฟล์ ${attachment.name}`
          }
          className="shrink-0 min-h-11 px-3 border-l border-[var(--border)] bg-[var(--primary)]/[0.08] hover:bg-[var(--primary)] text-[var(--primary-bright)] hover:text-white flex items-center justify-center gap-1.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary-bright)]"
        >
          <MessageCircle size={13} strokeWidth={1.8} className="shrink-0" />
          <span>{lang === 'en' ? 'Ask AI' : 'ถาม AI'}</span>
        </button>
      )}
    </div>
  );
}
