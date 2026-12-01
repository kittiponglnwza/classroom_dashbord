import { useState, useId } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowLeft, Calendar, Paperclip, Clock,
  Award, BookOpen, ExternalLink, Trash2, Edit2, X,
  ClipboardCheck, RefreshCw
} from 'lucide-react';
import { t } from '../utils/i18n';
import { getCourseBadgeColor } from '../utils/colors';
import { calculateDueState, parseLocalDateInput } from '../utils/dateUtils';
import { sanitizeExternalUrl } from '../utils/sanitize';
import { useSettings } from '../contexts/SettingsContext';
import { useClassroom } from '../contexts/ClassroomContext';
import { useClassroomUI } from '../contexts/ClassroomUIContext';
import PageHeader from '../components/PageHeader';
import AttachmentRow from '../components/AttachmentRow';
import StudyNotesPanel from '../components/StudyNotesPanel';

function formatDueDateDisplay(dueDate, lang) {
  if (!dueDate) return null;
  const parsed = parseLocalDateInput(dueDate);
  if (!parsed) return dueDate;
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim());
  return parsed.toLocaleDateString(lang === 'en' ? 'en-US' : 'th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(isDateOnly ? {} : { hour: '2-digit', minute: '2-digit' })
  });
}

function toDatetimeLocalValue(dueDate) {
  if (!dueDate) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim())) return `${dueDate.trim()}T23:59`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(dueDate)) return dueDate;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(dueDate)) return dueDate.slice(0, 16);
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function formatSubmissionTimestamp(isoString, lang) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getSubmissionBadgeInfo(state, lang) {
  switch (String(state || '').toUpperCase()) {
    case 'RETURNED':
      return {
        label: t('submissionStateReturned', lang),
        className: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
      };
    case 'TURNED_IN':
      return {
        label: t('submissionStateTurnedIn', lang),
        className: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
      };
    case 'RECLAIMED_BY_STUDENT':
      return {
        label: t('submissionStateReclaimed', lang),
        className: 'bg-amber-500/15 text-amber-400 border-amber-500/30'
      };
    default:
      return {
        label: t('submissionStateAssigned', lang),
        className: 'bg-[var(--app-bg)] text-[var(--text-secondary)] border-[var(--border)]'
      };
  }
}

export default function AssignmentDetail() {
  const { lang } = useSettings();
  const {
    assignments, courseNotes = [], isSyncing = false, syncClassroom,
    handleStatusChange, handleNotesChange,
    handleDueDateChange, handleUpdateAssignment, handleDeleteAssignment,
    handleAddCourseNote, handleUpdateCourseNote, handleDeleteCourseNote
  } = useClassroom();
  const ui = useClassroomUI();
  const visibleCourses = ui?.visibleCourses || [];

  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const assignment = assignments.find(a => String(a.id) === String(id));

  const [prevId, setPrevId] = useState(id);
  const [isEditingDueDate, setIsEditingDueDate] = useState(false);
  const [tempDueDate, setTempDueDate] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isEditingTask, setIsEditingTask] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editCourse, setEditCourse] = useState('');
  const [editPoints, setEditPoints] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const statusId = useId();
  const editTitleId = useId();
  const editCourseId = useId();
  const editPointsId = useId();
  const editDescId = useId();

  if (prevId !== id) {
    setPrevId(id);
    setConfirmDelete(false);
    setIsEditingTask(false);
    setIsEditingDueDate(false);
  }

  const fromPath = location.state?.from || '';

  const getBackLabel = () => {
    if (fromPath === '/') {
      return t('backToHome', lang);
    }
    if (fromPath.startsWith('/courses')) {
      const courseName = location.state?.fromCourse || assignment?.course;
      if (courseName && fromPath.includes('selected=')) {
        return t('backToCourse', lang, { course: courseName });
      }
      return t('courses', lang);
    }
    if (fromPath.startsWith('/schedule')) {
      return t('backToSchedule', lang);
    }
    return t('backDashboard', lang);
  };

  const handleBack = () => {
    if (fromPath) {
      navigate(fromPath);
    } else if (assignment?.course) {
      navigate('/dashboard');
    } else {
      navigate('/dashboard');
    }
  };

  if (!assignment) {
    return (
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-8 text-center max-w-lg mx-auto mt-10 space-y-4">
        <h3 className="text-lg font-medium text-[var(--text-heading)]">{t('detailNotFound', lang)}</h3>
        <p className="text-[var(--text-secondary)] text-xs">{t('detailNotFoundDesc', lang)}</p>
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

  const { title, course, courseCode, dueDate, status, points, attachments, description, courseColor, googleLink, submission } = assignment;
  const safeGoogleLink = sanitizeExternalUrl(googleLink);
  const safeSubmissionLink = sanitizeExternalUrl(submission?.alternateLink) || safeGoogleLink;
  const isCustomTask = String(id).startsWith('assign-');
  const hasSubmissionProp = Object.prototype.hasOwnProperty.call(assignment, 'submission');
  const showYourWork = !isCustomTask || Boolean(submission);
  const submissionBadge = submission ? getSubmissionBadgeInfo(submission.state, lang) : null;
  const submissionUpdatedText = submission?.updateTime ? formatSubmissionTimestamp(submission.updateTime, lang) : '';
  const submittedAttachments = Array.isArray(submission?.attachments) ? submission.attachments : [];
  const submittedAnswer = typeof submission?.answer === 'string' ? submission.answer.trim() : '';
  const isTurnedInOrReturned = submission?.state === 'TURNED_IN' || submission?.state === 'RETURNED';
  const hasAssignedGrade = typeof submission?.assignedGrade === 'number' && Number.isFinite(submission.assignedGrade);

  const getDaysLeft = () => {
    const state = calculateDueState(dueDate, status);
    switch (state.type) {
      case 'done':
        return { text: t('completed', lang), color: 'text-emerald-400' };
      case 'read':
        return { text: t('read', lang), color: 'text-sky-400' };
      case 'noDate':
        return { text: t('noDueDate', lang), color: 'text-[#9D9D9D]' };
      case 'overdue':
        return {
          text: state.diffDays === 0
            ? t('overdueHrs', lang, { hrs: state.diffHrs })
            : t('overdueDays', lang, { days: state.diffDays }),
          color: 'text-rose-400'
        };
      case 'dueToday':
        return {
          text: state.diffHrs === 0
            ? t('minsLeftToday', lang, { mins: state.diffMins })
            : t('hrsLeftToday', lang, { hrs: state.diffHrs }),
          color: 'text-amber-400 font-semibold'
        };
      case 'dueTomorrow':
        return { text: t('dueTomorrow', lang), color: 'text-amber-400' };
      case 'dueLater':
        return { text: t('daysLeft', lang, { days: state.diffDays }), color: 'text-[#FFFFFF]' };
      default:
        return { text: t('noDueDate', lang), color: 'text-[#9D9D9D]' };
    }
  };

  const daysInfo = getDaysLeft();
  const formattedDue = formatDueDateDisplay(dueDate, lang);

  const openTaskEditor = () => {
    setEditTitle(title || '');
    setEditCourse(course || '');
    setEditPoints(points === null || points === undefined ? '' : String(points));
    setEditDescription(description || '');
    setIsEditingTask(true);
  };

  const saveTaskEdit = (e) => {
    e.preventDefault();
    if (!editTitle.trim() || !handleUpdateAssignment) return;
    const courseObj = visibleCourses.find(c => c.name === editCourse);
    handleUpdateAssignment(id, {
      title: editTitle.trim(),
      course: editCourse || course,
      courseCode: courseObj?.code || courseCode,
      courseId: courseObj?.id || assignment.courseId,
      courseColor: courseObj?.color || courseColor,
      points: editPoints === '' ? null : Number(editPoints),
      description: editDescription
    });
    setIsEditingTask(false);
  };

  const sourceCrumb = fromPath.startsWith('/courses')
    ? { label: t('courses', lang), to: fromPath }
    : fromPath === '/'
      ? { label: t('home', lang), to: '/' }
      : fromPath.startsWith('/schedule')
        ? { label: t('schedule', lang), to: fromPath }
        : { label: t('assignmentsNav', lang), to: '/dashboard' };

  return (
    <div className="space-y-6">
      <PageHeader
        backAction={
          <button
            type="button"
            onClick={handleBack}
            data-testid="assignment-back-button"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3 h-8 rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft size={14} strokeWidth={1.5} />
            <span>{getBackLabel()}</span>
          </button>
        }
        breadcrumbs={[
          sourceCrumb,
          ...(course ? [{ label: course, to: `/courses?selected=${encodeURIComponent(course)}&tab=assignments` }] : []),
          { label: lang === 'th' ? 'รายละเอียดงาน' : 'Details' }
        ]}
        title={title}
        description={courseCode ? `${courseCode} • ${course}` : course}
        actions={
          <>
            {course && (
              <Link
                to={`/courses?selected=${encodeURIComponent(course)}&tab=assignments`}
                state={{ from: `${location.pathname}${location.search}` }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--primary-bright)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3.5 h-9 rounded-lg transition-colors"
              >
                <BookOpen size={14} strokeWidth={1.5} />
                <span>{t('openCoursePage', lang)}</span>
              </Link>
            )}
            {isCustomTask && handleUpdateAssignment && !isEditingTask && (
              <button
                type="button"
                onClick={openTaskEditor}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
              >
                <Edit2 size={13} />
                <span>{t('editTaskBtn', lang)}</span>
              </button>
            )}
            {isCustomTask && handleDeleteAssignment && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmDelete) {
                      setConfirmDelete(true);
                      return;
                    }
                    handleDeleteAssignment(id);
                    handleBack();
                  }}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    confirmDelete
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'text-rose-400 bg-[var(--surface)] hover:bg-rose-500/15 border-[var(--border)]'
                  }`}
                >
                  <Trash2 size={14} />
                  <span>{confirmDelete ? t('confirmBtn', lang) : t('deleteBtn', lang)}</span>
                </button>
                {confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="inline-flex items-center gap-1 text-xs font-medium px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    <X size={13} />
                    <span>{t('cancelBtn', lang)}</span>
                  </button>
                )}
              </div>
            )}
            {safeGoogleLink && (
              <a
                href={safeGoogleLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3.5 py-2.5 rounded-xl transition-colors"
              >
                <span>Google Classroom</span>
                <ExternalLink size={13} className="text-[var(--text-muted)]" />
              </a>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 md:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
              <div className="flex items-center gap-2">
                <span className={`text-xs font-mono font-medium px-3 py-1 rounded-lg ${getCourseBadgeColor(courseColor)}`}>
                  {courseCode ? `${courseCode} • ${course}` : course}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <label htmlFor={statusId} className="text-xs text-[var(--text-secondary)] font-medium">{t('statusLabel', lang)}</label>
                <select
                  id={statusId}
                  aria-label={t('statusLabel', lang)}
                  value={status}
                  onChange={(e) => handleStatusChange(id, e.target.value)}
                  className={`text-xs px-3 h-9 rounded-lg bg-[var(--app-bg)] border border-[var(--border)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] font-medium transition-colors ${
                    status === 'todo'
                      ? 'text-[var(--text-primary)]'
                      : status === 'doing'
                        ? 'text-amber-400'
                        : status === 'read'
                          ? 'text-sky-400'
                          : 'text-emerald-400'
                  }`}
                >
                  <option value="todo">{t('todo', lang)}</option>
                  <option value="doing">{t('doing', lang)}</option>
                  <option value="done">{t('done', lang)}</option>
                  <option value="read">{t('read', lang)}</option>
                </select>
              </div>
            </div>

            {isEditingTask ? (
              <form onSubmit={saveTaskEdit} className="space-y-4 bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-4">
                <div className="space-y-1.5">
                  <label htmlFor={editTitleId} className="block text-xs font-medium text-[var(--text-primary)]">{lang === 'en' ? 'Title *' : 'ชื่องาน *'}</label>
                  <input
                    id={editTitleId}
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full h-9 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-3 text-sm text-[var(--text-heading)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor={editCourseId} className="block text-xs font-medium text-[var(--text-primary)]">{lang === 'en' ? 'Subject' : 'วิชา'}</label>
                    <select
                      id={editCourseId}
                      value={editCourse}
                      onChange={(e) => setEditCourse(e.target.value)}
                      className="w-full h-9 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-3 text-xs text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                    >
                      {!visibleCourses.some(c => c.name === editCourse) && editCourse && (
                        <option value={editCourse}>{editCourse}</option>
                      )}
                      {visibleCourses.map(c => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor={editPointsId} className="block text-xs font-medium text-[var(--text-primary)]">{lang === 'en' ? 'Points' : 'คะแนนเต็ม'}</label>
                    <input
                      id={editPointsId}
                      type="number"
                      min="0"
                      max="1000"
                      value={editPoints}
                      onChange={(e) => setEditPoints(e.target.value)}
                      className="w-full h-9 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-3 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={editDescId} className="block text-xs font-medium text-[var(--text-primary)]">{t('descriptionHeader', lang)}</label>
                  <textarea
                    id={editDescId}
                    rows="4"
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-lg p-3 text-xs text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingTask(false)}
                    className="px-4 h-9 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    {t('cancelBtn', lang)}
                  </button>
                  <button
                    type="submit"
                    className="px-4 h-9 rounded-lg text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white cursor-pointer"
                  >
                    {t('saveBtn', lang)}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-4 flex items-center gap-3">
                      <Calendar size={16} strokeWidth={1.5} className="text-[var(--text-muted)] shrink-0" />
                      <div className="flex-1 min-w-0">
                        <span className="text-[11px] text-[var(--text-muted)] block">{t('dueDateLabel', lang)}</span>
                        {isEditingDueDate ? (
                          <div className="flex items-center gap-1 mt-0.5">
                            <input
                              type="datetime-local"
                              aria-label={t('dueDateLabel', lang)}
                              className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                              value={tempDueDate}
                              onChange={(e) => setTempDueDate(e.target.value)}
                              onBlur={() => {
                                if (tempDueDate !== toDatetimeLocalValue(dueDate)) {
                                  handleDueDateChange(id, tempDueDate);
                                }
                                setIsEditingDueDate(false);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.currentTarget.blur();
                                } else if (e.key === 'Escape') {
                                  setIsEditingDueDate(false);
                                }
                              }}
                              autoFocus
                            />
                            {tempDueDate && (
                              <button
                                type="button"
                                aria-label={t('noDueDate', lang)}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setTempDueDate('');
                                  handleDueDateChange(id, '');
                                  setIsEditingDueDate(false);
                                }}
                                title={t('noDueDate', lang)}
                                className="p-1 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer shrink-0"
                              >
                                <X size={14} strokeWidth={1.5} />
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="text-xs font-mono font-medium text-[var(--text-heading)] hover:text-[var(--primary-bright)] border-b border-dashed border-[var(--border-strong)] text-left truncate max-w-full cursor-pointer tabular-nums"
                            onClick={() => {
                              setTempDueDate(toDatetimeLocalValue(dueDate));
                              setIsEditingDueDate(true);
                            }}
                          >
                            {formattedDue || t('noDueDate', lang)}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-4 flex items-center gap-3">
                      <Award size={16} strokeWidth={1.5} className="text-[var(--text-muted)] shrink-0" />
                      <div>
                        <span className="text-[11px] text-[var(--text-muted)] block">{t('gradeWeightLabel', lang)}</span>
                        <span className="text-xs font-mono font-medium text-[var(--text-heading)] tabular-nums">
                          {hasAssignedGrade
                            ? (typeof points === 'number'
                                ? `${submission.assignedGrade} / ${points} ${lang === 'en' ? 'Points' : 'คะแนน'}`
                                : `${submission.assignedGrade} ${lang === 'en' ? 'Points' : 'คะแนน'}`)
                            : typeof points === 'number'
                              ? `${points} ${lang === 'en' ? 'Points' : 'คะแนน'}`
                              : t('ungraded', lang)}
                        </span>
                      </div>
                    </div>

                    <div className="bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-4 flex items-center gap-3">
                      <Clock size={16} strokeWidth={1.5} className="text-[var(--text-muted)] shrink-0" />
                      <div>
                        <span className="text-[11px] text-[var(--text-muted)] block">{t('countdownLabel', lang)}</span>
                        <span className={`text-xs font-mono font-medium tabular-nums ${daysInfo.color}`}>{daysInfo.text}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <h3 className="text-xs font-medium text-[var(--text-heading)]">{t('descriptionHeader', lang)}</h3>
                  <p className="text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-line bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-5">
                    {description || t('noDescription', lang)}
                  </p>
                </div>
              </>
            )}

            {attachments && attachments.length > 0 && (
              <div className="space-y-3 pt-2">
                <h3 className="text-xs font-medium text-[var(--text-heading)] flex items-center gap-2">
                  <Paperclip size={15} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                  <span>{t('attachmentsHeader', lang)}</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {attachments.map((file, i) => (
                    <AttachmentRow
                      key={i}
                      attachment={file}
                      course={course}
                      courseId={assignment.courseId || ''}
                      sourceTitle={title}
                      sourceKind="assignment"
                      assignmentId={id}
                      lang={lang}
                      testIdPrefix="assignment-attachment"
                      index={i}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {showYourWork && (
            <section
              data-testid="your-work-section"
              aria-label={t('yourWorkHeader', lang)}
              className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 md:p-8 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ClipboardCheck size={16} strokeWidth={1.5} className="text-[var(--primary-bright)] shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-medium text-[var(--text-heading)] leading-tight">
                      {t('yourWorkHeader', lang)}
                    </h2>
                    {submissionUpdatedText && (
                      <p className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums mt-0.5">
                        {t('submissionUpdatedAt', lang, { time: submissionUpdatedText })}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {submissionBadge && (
                    <span
                      data-testid="submission-state-badge"
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border ${submissionBadge.className}`}
                    >
                      {submissionBadge.label}
                    </span>
                  )}
                  {submission?.late && (
                    <span
                      data-testid="submission-late-badge"
                      className="text-[11px] font-medium px-2.5 py-1 rounded-lg border bg-rose-500/15 text-rose-400 border-rose-500/30"
                    >
                      {t('submissionLateBadge', lang)}
                    </span>
                  )}
                  {hasAssignedGrade && (
                    <span
                      data-testid="submission-grade-badge"
                      className="text-[11px] font-mono font-medium px-2.5 py-1 rounded-lg border bg-[var(--primary)]/15 text-[var(--primary-bright)] border-[var(--primary)]/30 tabular-nums"
                    >
                      {typeof points === 'number'
                        ? `${submission.assignedGrade} / ${points}`
                        : `${submission.assignedGrade} ${lang === 'en' ? 'pts' : 'คะแนน'}`}
                    </span>
                  )}
                  {safeSubmissionLink && (
                    <a
                      href={safeSubmissionLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] bg-[var(--app-bg)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-2.5 h-7 rounded-lg transition-colors"
                    >
                      <span>{t('manageInClassroom', lang)}</span>
                      <ExternalLink size={11} className="text-[var(--text-muted)]" />
                    </a>
                  )}
                </div>
              </div>

              {!hasSubmissionProp || submission === undefined ? (
                <div className="bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[var(--text-secondary)]">
                    {t('submissionSyncPrompt', lang)}
                  </p>
                  {typeof syncClassroom === 'function' && (
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => syncClassroom()}
                      data-testid="submission-sync-button"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[var(--primary)] hover:bg-[var(--primary-hover)] disabled:opacity-50 px-3 h-8 rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      <RefreshCw size={13} strokeWidth={1.5} className={isSyncing ? 'animate-spin' : ''} />
                      <span>{isSyncing ? t('syncing', lang) : t('sync', lang)}</span>
                    </button>
                  )}
                </div>
              ) : submission === null ? (
                <p className="text-xs text-[var(--text-secondary)] bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-4">
                  {t('submissionNotFound', lang)}
                </p>
              ) : (
                <div className="space-y-4">
                  {submittedAnswer && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-medium text-[var(--text-heading)]">
                        {t('submissionAnswerHeader', lang)}
                      </h3>
                      <p
                        data-testid="submission-answer-text"
                        className="text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-line bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-4"
                      >
                        {submittedAnswer}
                      </p>
                    </div>
                  )}

                  {submittedAttachments.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-medium text-[var(--text-heading)] flex items-center gap-2">
                        <Paperclip size={14} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                        <span>{t('submissionFilesHeader', lang, { count: submittedAttachments.length })}</span>
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {submittedAttachments.map((file, i) => (
                          <AttachmentRow
                            key={file.link || file.driveFileId || `${file.name}-${i}`}
                            attachment={file}
                            course={course}
                            courseId={assignment.courseId || ''}
                            sourceTitle={title}
                            sourceKind="submission"
                            assignmentId={id}
                            lang={lang}
                            testIdPrefix="submission-attachment"
                            index={i}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {!submittedAnswer && submittedAttachments.length === 0 && (
                    <p
                      data-testid="submission-empty-message"
                      className="text-xs text-[var(--text-secondary)] bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-4"
                    >
                      {isTurnedInOrReturned
                        ? t('submissionNoFilesTurnedIn', lang)
                        : t('submissionEmptyAssigned', lang)}
                    </p>
                  )}
                </div>
              )}
            </section>
          )}
        </div>

        <div className="min-w-0">
          <StudyNotesPanel
            scopeType="assignment"
            scopeId={id}
            scopeTitle={title}
            courseId={assignment.courseId || ''}
            courseName={course || ''}
            courseCode={courseCode || ''}
            courseNotes={courseNotes}
            onAddNote={handleAddCourseNote}
            onUpdateNote={handleUpdateCourseNote}
            onDeleteNote={handleDeleteCourseNote}
            legacyAssignmentNote={assignment.notes || ''}
            onLegacyAssignmentNotesChange={handleNotesChange}
            lang={lang}
          />
        </div>
      </div>
    </div>
  );
}
