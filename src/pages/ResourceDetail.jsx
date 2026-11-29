import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Paperclip,
  FileText,
  Megaphone,
  BookOpen,
  ExternalLink,
  Pin,
  Plus,
  Check,
  Trash2,
  ArrowUpRight,
} from 'lucide-react';
import { t } from '../utils/i18n';
import { getCourseBadgeColor } from '../utils/colors';
import { sanitizeExternalUrl } from '../utils/sanitize';
import { useSettings } from '../contexts/SettingsContext';
import { useClassroom } from '../contexts/ClassroomContext';
import { useClassroomUI } from '../contexts/ClassroomUIContext';
import PageHeader from '../components/PageHeader';
import AttachmentRow from '../components/AttachmentRow';
import StudyNotesPanel from '../components/StudyNotesPanel';

export default function ResourceDetail() {
  const { lang } = useSettings();
  const isEn = lang === 'en';
  const {
    resources = [],
    assignments = [],
    courseNotes = [],
    handleTrackAsAssignment,
    handleUntrackAssignment,
    handleAddCourseNote,
    handleUpdateCourseNote,
    handleDeleteCourseNote,
  } = useClassroom();
  const ui = useClassroomUI();
  const isItemPinned = ui?.isItemPinned || (() => false);
  const handleTogglePinItem = ui?.handleTogglePinItem || null;

  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const decodedId = id ? decodeURIComponent(id) : '';
  const resource = resources.find((r) => String(r.id) === String(decodedId) || String(r.id) === String(id));
  const fromPath = location.state?.from || '';

  const getBackLabel = () => {
    if (fromPath === '/') {
      return t('backToHome', lang);
    }
    if (fromPath.startsWith('/courses')) {
      const courseName = location.state?.fromCourse || resource?.course;
      if (courseName && fromPath.includes('selected=')) {
        return t('backToCourse', lang, { course: courseName });
      }
      return t('courses', lang);
    }
    if (resource?.course) {
      return t('backToCourse', lang, { course: resource.course });
    }
    return t('courses', lang);
  };

  const handleBack = () => {
    if (fromPath) {
      navigate(fromPath);
    } else if (resource?.course) {
      navigate(`/courses?selected=${encodeURIComponent(resource.course)}&tab=resources`);
    } else {
      navigate('/courses');
    }
  };

  if (!resource) {
    return (
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-8 text-center max-w-lg mx-auto mt-10 space-y-4">
        <h3 className="text-lg font-medium text-[var(--text-heading)]">
          {isEn ? 'Post Not Found' : 'ไม่พบประกาศหรือเอกสารนี้'}
        </h3>
        <p className="text-[var(--text-secondary)] text-xs">
          {isEn
            ? 'This announcement or material may have been removed or not synced yet.'
            : 'ประกาศหรือสื่อการสอนนี้อาจถูกลบออกแล้ว หรือยังไม่ได้ซิงก์จาก Google Classroom'}
        </p>
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-2 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-medium text-xs px-4 h-9 rounded-lg transition-colors cursor-pointer"
        >
          <ArrowLeft size={15} strokeWidth={1.5} />
          <span>{getBackLabel()}</span>
        </button>
      </div>
    );
  }

  const {
    title,
    description,
    type,
    creationTime,
    attachments = [],
    googleLink,
    course,
    courseId,
    courseCode,
    courseColor,
  } = resource;

  const safeGoogleLink = sanitizeExternalUrl(googleLink);
  const pinned = isItemPinned(resource.id);
  const trackedAssignment = assignments.find((a) => String(a.parentResourceId) === String(resource.id)) || null;

  const formattedDate = creationTime
    ? new Date(creationTime).toLocaleDateString(isEn ? 'en-US' : 'th-TH', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const isAnnouncement = type === 'announcement';
  const typeMeta = isAnnouncement
    ? {
        label: t('announcementType', lang),
        badge: 'text-amber-400 bg-amber-500/12 border border-amber-500/25',
        icon: <Megaphone size={13} strokeWidth={1.5} className="text-amber-400" />,
      }
    : {
        label: t('materialType', lang),
        badge: 'text-[#3794FF] bg-[#007ACC]/15 border border-[#007ACC]/35',
        icon: <FileText size={13} strokeWidth={1.5} className="text-[#3794FF]" />,
      };

  const courseResourcesUrl = course
    ? `/courses?selected=${encodeURIComponent(course)}&tab=resources`
    : '/courses';

  const sourceCrumb =
    fromPath === '/'
      ? { label: t('home', lang), to: '/' }
      : { label: t('courses', lang), to: fromPath.startsWith('/courses') ? fromPath : '/courses' };

  const hasDistinctBody = Boolean(description && description.trim() && description.trim() !== String(title || '').trim());

  return (
    <div className="space-y-6">
      <PageHeader
        backAction={
          <button
            type="button"
            onClick={handleBack}
            data-testid="resource-back-button"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3 h-8 rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft size={14} strokeWidth={1.5} />
            <span>{getBackLabel()}</span>
          </button>
        }
        breadcrumbs={[
          sourceCrumb,
          ...(course ? [{ label: course, to: courseResourcesUrl }] : []),
          { label: typeMeta.label },
        ]}
        title={title}
        description={courseCode && courseCode !== 'CLASSROOM' ? `${courseCode} • ${course}` : course}
        actions={
          <>
            {course && !fromPath.startsWith('/courses') && (
              <Link
                to={courseResourcesUrl}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--primary-bright)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3.5 h-9 rounded-lg transition-colors"
              >
                <BookOpen size={14} strokeWidth={1.5} />
                <span>{t('openCoursePage', lang)}</span>
              </Link>
            )}

            {handleTogglePinItem && (
              <button
                type="button"
                onClick={() => handleTogglePinItem(resource.id)}
                aria-pressed={pinned}
                data-testid="resource-pin-button"
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 h-9 rounded-lg border transition-colors cursor-pointer ${
                  pinned
                    ? 'text-amber-400 bg-amber-500/12 border-amber-500/30'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)]'
                }`}
              >
                <Pin size={13} strokeWidth={1.5} className={pinned ? 'fill-amber-400/25' : ''} />
                <span>{pinned ? (isEn ? 'Pinned' : 'ปักหมุดแล้ว') : isEn ? 'Pin' : 'ปักหมุด'}</span>
              </button>
            )}

            {trackedAssignment ? (
              <div className="inline-flex items-center rounded-lg border border-emerald-500/25 bg-emerald-500/12 overflow-hidden h-9">
                <Link
                  to={`/assignments/${trackedAssignment.id}`}
                  state={{ from: `${location.pathname}${location.search}`, fromCourse: course }}
                  data-testid="resource-open-tracked-task"
                  className="text-xs font-medium px-3 h-full text-emerald-400 hover:bg-emerald-500/15 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Check size={13} strokeWidth={1.6} />
                  <span>{t('trackedAsTask', lang)}</span>
                  <ArrowUpRight size={12} strokeWidth={1.5} />
                </Link>
                {handleUntrackAssignment && (
                  <button
                    type="button"
                    onClick={() => handleUntrackAssignment(resource.id)}
                    title={t('untrackTask', lang)}
                    aria-label={t('untrackTask', lang)}
                    className="px-2.5 h-full text-rose-400 hover:bg-rose-500/20 border-l border-emerald-500/25 transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} strokeWidth={1.5} />
                  </button>
                )}
              </div>
            ) : (
              handleTrackAsAssignment && (
                <button
                  type="button"
                  data-testid="resource-track-task-btn"
                  onClick={() => handleTrackAsAssignment(resource)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3.5 h-9 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus size={13} strokeWidth={1.5} />
                  <span>{t('trackAsTask', lang)}</span>
                </button>
              )
            )}

            {safeGoogleLink && (
              <a
                href={safeGoogleLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3.5 h-9 rounded-lg transition-colors"
              >
                <span>Google Classroom</span>
                <ExternalLink size={13} strokeWidth={1.5} className="text-[var(--text-muted)]" />
              </a>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Main Reading Surface */}
        <div className="lg:col-span-2 space-y-6 min-w-0">
          <article className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 md:p-8 space-y-6">
            {/* Metadata Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 ${typeMeta.badge}`}>
                  {typeMeta.icon}
                  <span>{typeMeta.label}</span>
                </span>
                {course && (
                  <span className={`text-xs font-mono font-medium px-2.5 py-1 rounded-md ${getCourseBadgeColor(courseColor)}`}>
                    {courseCode && courseCode !== 'CLASSROOM' ? `${courseCode} • ${course}` : course}
                  </span>
                )}
              </div>

              {formattedDate && (
                <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] inline-flex items-center gap-1.5">
                  <Calendar size={13} strokeWidth={1.5} />
                  <span>{formattedDate}</span>
                </span>
              )}
            </div>

            {/* Post Content */}
            <div className="space-y-2.5">
              <h2 className="text-xs font-medium text-[var(--text-secondary)]">
                {isAnnouncement
                  ? isEn
                    ? 'Announcement Details'
                    : 'รายละเอียดประกาศ'
                  : isEn
                    ? 'Material Details'
                    : 'รายละเอียดสื่อการสอน'}
              </h2>
              <div className="bg-[var(--app-bg)] border border-[var(--border)] rounded-lg p-5">
                <p className="text-[14px] text-[var(--text-primary)] leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]">
                  {hasDistinctBody ? description : title}
                </p>
              </div>
            </div>

            {/* Attachments with direct Ask AI -> linked Course Notes */}
            {attachments.length > 0 && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium text-[var(--text-heading)] flex items-center gap-2">
                    <Paperclip size={14} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                    <span>
                      {isEn ? `Attachments (${attachments.length})` : `ไฟล์แนบ (${attachments.length})`}
                    </span>
                  </h3>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {isEn
                      ? 'Summaries saved from Ask AI appear in Study Notes on the right'
                      : 'สรุปที่กดเซฟจาก "ถาม AI" จะขึ้นในกล่องโน้ตด้านขวาทันที'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {attachments.map((file, i) => (
                    <AttachmentRow
                      key={i}
                      attachment={file}
                      course={course || ''}
                      courseId={courseId || ''}
                      resourceId={resource.id}
                      sourceTitle={title}
                      sourceKind="resource"
                      lang={lang}
                      testIdPrefix="resource-detail-attachment"
                      index={i}
                    />
                  ))}
                </div>
              </div>
            )}
          </article>
        </div>

        {/* Right Column: 2-Way Synced Course Study Notes Panel */}
        <div className="min-w-0">
          <StudyNotesPanel
            scopeType="resource"
            scopeId={resource.id}
            scopeTitle={title}
            courseId={courseId || ''}
            courseName={course || ''}
            courseCode={courseCode || ''}
            courseNotes={courseNotes}
            onAddNote={handleAddCourseNote}
            onUpdateNote={handleUpdateCourseNote}
            onDeleteNote={handleDeleteCourseNote}
            lang={lang}
          />
        </div>
      </div>
    </div>
  );
}
