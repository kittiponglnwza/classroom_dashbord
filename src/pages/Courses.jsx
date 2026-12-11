import { useState, useMemo, useCallback, useEffect } from 'react';
import { usePersistentView } from '../hooks/usePersistentView';
import { useSearchParams, useNavigate, useLocation, Link } from 'react-router-dom';
import AssignmentCard from '../components/AssignmentCard';
import AttachmentRow from '../components/AttachmentRow';
import CourseNotesTab from '../components/CourseNotesTab';
import PageHeader from '../components/PageHeader';
import SectionHeader from '../components/SectionHeader';
import {
  User, BookOpen, ChevronRight, Eye, EyeOff, ArrowLeft,
  Megaphone, FileText, ExternalLink, Calendar,
  Check, Trash2, Pin, Plus, Search, ChevronDown, ChevronUp,
  LayoutGrid, List, Hash, Filter, FolderOpen, Cloud, RefreshCw, AlertCircle
} from 'lucide-react';
import { t } from '../utils/i18n';
import { sanitizeExternalUrl } from '../utils/sanitize';
import { getActiveEmail, getToken } from '../utils/storage';
import { syncManager } from '../services/SyncManager';
import {
  getTabStyles,
  getTabBadgeStyles, getTrackButtonStyles, getCourseBadgeColor, getCourseDotClass
} from '../utils/colors';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useClassroom } from '../contexts/ClassroomContext';
import { useClassroomUI } from '../contexts/ClassroomUIContext';

function ResourceCard({
  resource,
  assignments = [],
  courseNotes = [],
  fromUrl = '/courses',
  onTrackAsAssignment,
  onUntrackAssignment,
  isPinned = false,
  onTogglePin = null,
  courseColor,
  lang = 'en',
  viewMode = 'grid',
  isHighlighted = false
}) {
  const { id, title, description, type, creationTime, attachments, googleLink } = resource;
  const safeGoogleLink = sanitizeExternalUrl(googleLink);
  const [isExpanded, setIsExpanded] = useState(isHighlighted);
  const [isListExpanded, setIsListExpanded] = useState(isHighlighted);

  const resourceDetailUrl = `/resources/${encodeURIComponent(id)}`;
  const resourceNavState = { from: fromUrl, fromCourse: resource.course || '' };

  const linkedNoteCount = courseNotes.filter((n) => {
    if (!n) return false;
    if (n.sourceResourceId && String(n.sourceResourceId) === String(id)) return true;
    if (n.sourceTitle && title && String(n.sourceTitle).trim().toLowerCase() === String(title).trim().toLowerCase()) {
      return true;
    }
    return false;
  }).length;

  const formattedDate = new Date(creationTime).toLocaleDateString(lang === 'en' ? 'en-US' : 'th-TH', {
    day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit'
  });

  const resourceType = type === 'announcement'
    ? {
        label: t('announcementType', lang),
        badge: 'text-amber-400 bg-amber-500/15 border border-amber-500/30',
        icon: <Megaphone size={13} className="text-amber-400" />
      }
    : {
        label: t('materialType', lang),
        badge: 'text-[#3794FF] bg-[#007ACC]/20 border border-[#007ACC]/40',
        icon: <FileText size={13} className="text-[#3794FF]" />
      };

  const isTracked = assignments.some(a => a.parentResourceId === id);

  const shouldTruncate = description && description.length > 180;
  const displayText = shouldTruncate && !isExpanded
    ? description.substring(0, 180) + '...'
    : description;

  if (viewMode === 'list' && !isListExpanded) {
    return (
      <div className="group bg-[var(--surface)] hover:bg-[var(--surface-elevated)] border border-[var(--border)] rounded-xl px-4 py-2.5 flex items-center justify-between gap-2.5 transition-colors">
        <Link
          to={resourceDetailUrl}
          state={resourceNavState}
          data-testid={`resource-open-link-${id}`}
          className="flex-1 min-w-0 flex items-center justify-between gap-3 py-0.5 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-[var(--app-bg)] border border-[var(--border)]">
              {resourceType.icon}
            </div>
            <span className="text-sm font-medium text-[var(--text-heading)] truncate group-hover:text-[var(--primary-bright)] transition-colors">
              {title}
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-3 text-[var(--text-muted)] font-mono tabular-nums shrink-0">
            {linkedNoteCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--primary-bright)]">
                <FileText aria-hidden="true" size={12} strokeWidth={1.5} />
                <span>{linkedNoteCount}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-xs">
              <Calendar aria-hidden="true" size={13} strokeWidth={1.5} />
              <span>{formattedDate}</span>
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          {onTogglePin && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(id);
              }}
              aria-label={isPinned ? (lang === 'en' ? 'Unpin' : 'เลิกปักหมุด') : (lang === 'en' ? 'Pin' : 'ปักหมุด')}
              aria-pressed={isPinned}
              title={isPinned ? (lang === 'en' ? 'Unpin' : 'เลิกปักหมุด') : (lang === 'en' ? 'Pin to top' : 'ปักหมุดไว้บนสุด')}
              className={`w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
                isPinned
                  ? 'text-amber-400 bg-amber-500/12 border-amber-500/30'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--app-bg)] border-[var(--border)]'
              }`}
            >
              <Pin aria-hidden="true" size={14} strokeWidth={1.5} className={isPinned ? 'fill-amber-400/25' : ''} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsListExpanded(true)}
            aria-label={lang === 'en' ? 'Expand post' : 'ดูรายละเอียดประกาศ'}
            aria-expanded={false}
            className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1 flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <ChevronDown aria-hidden="true" size={15} strokeWidth={1.5} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`bg-[var(--surface)] border rounded-xl p-5 transition-colors flex flex-col justify-between ${
        isHighlighted
          ? 'border-[var(--primary)]'
          : isPinned
            ? 'border-amber-500/30'
            : 'border-[var(--border)]'
      }`}
    >
      {viewMode === 'list' && (
        <div className="flex justify-between items-center -mt-1 mb-3 border-b border-[var(--border)] pb-2.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">{resourceType.label}</span>
          <button
            type="button"
            onClick={() => setIsListExpanded(false)}
            className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] rounded-lg transition-colors cursor-pointer"
            title={lang === 'en' ? 'Collapse' : 'ย่อ'}
          >
            <ChevronUp size={15} strokeWidth={1.5} />
          </button>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={`px-2 py-0.5 rounded font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${resourceType.badge}`}>
            {resourceType.icon}
            <span>{resourceType.label}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <span className="text-[var(--text-muted)] inline-flex items-center gap-1 text-[11px] font-mono tabular-nums whitespace-nowrap">
              <Calendar size={12} strokeWidth={1.5} className="shrink-0" />
              <span>{formattedDate}</span>
            </span>
            {onTogglePin && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePin(id);
                }}
                aria-label={isPinned ? (lang === 'en' ? 'Unpin' : 'เลิกปักหมุด') : (lang === 'en' ? 'Pin' : 'ปักหมุด')}
                title={isPinned ? (lang === 'en' ? 'Unpin' : 'เลิกปักหมุด') : (lang === 'en' ? 'Pin to top' : 'ปักหมุดไว้บนสุด')}
                className={`min-w-9 min-h-9 xl:min-w-7 xl:min-h-7 p-1.5 flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
                  isPinned
                    ? 'text-amber-400 bg-amber-500/12 border-amber-500/30'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--app-bg)] border-[var(--border)]'
                }`}
              >
                <Pin size={13} strokeWidth={1.5} className={isPinned ? 'fill-amber-400/25' : ''} />
              </button>
            )}
          </div>
        </div>

        <Link
          to={resourceDetailUrl}
          state={resourceNavState}
          data-testid={`resource-title-link-${id}`}
          className="block group/title rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          <h3 className="text-[var(--text-heading)] group-hover/title:text-[var(--primary-bright)] font-medium text-sm leading-snug transition-colors">
            {title}
          </h3>
        </Link>

        {description && description !== title && (
          <div className="space-y-1">
            <p className="text-xs text-[var(--text-secondary)] whitespace-pre-line leading-relaxed break-words">{displayText}</p>
            {shouldTruncate && (
              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="text-xs text-[var(--primary-bright)] hover:underline font-medium cursor-pointer mt-1"
              >
                {isExpanded ? (lang === 'en' ? 'Show Less' : 'ย่อข้อความ') : (lang === 'en' ? 'Read More' : 'อ่านเพิ่มเติม')}
              </button>
            )}
          </div>
        )}
      </div>

      {attachments && attachments.length > 0 && (
        <div className="border-t border-[var(--border)] pt-3.5 mt-4 space-y-2">
          <span className="text-[11px] text-[var(--text-muted)] font-medium block">
            {lang === 'en' ? `Attachments (${attachments.length})` : `ไฟล์แนบ (${attachments.length})`}
          </span>
          <div className="space-y-2">
            {attachments.map((att, idx) => {
              const safeAttLink = sanitizeExternalUrl(att.link);
              if (!safeAttLink) return null;
              return (
                <AttachmentRow
                  key={idx}
                  attachment={att}
                  course={resource.course || ''}
                  courseId={resource.courseId || ''}
                  resourceId={id}
                  sourceTitle={title}
                  sourceKind="resource"
                  lang={lang}
                  testIdPrefix="resource-attachment"
                  index={idx}
                />
              );
            })}
          </div>
        </div>
      )}

      <div className="border-t border-[var(--border)] pt-3.5 mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
        {isTracked ? (
          <div className="inline-flex items-center rounded-lg border border-emerald-500/25 bg-emerald-500/12 overflow-hidden shrink-0">
            <span className="text-xs font-medium px-3 min-h-9 xl:min-h-8 py-1.5 text-emerald-400 inline-flex items-center gap-1.5 whitespace-nowrap">
              <Check size={13} strokeWidth={1.5} className="shrink-0" />
              <span>{t('trackedAsTask', lang)}</span>
            </span>
            <button
              type="button"
              onClick={() => onUntrackAssignment(id)}
              title={t('untrackTask', lang)}
              aria-label={t('untrackTask', lang)}
              className="px-2.5 min-h-9 xl:min-h-8 py-1.5 text-rose-400 hover:bg-rose-500/20 border-l border-emerald-500/25 transition-colors cursor-pointer flex items-center justify-center"
            >
              <Trash2 size={13} strokeWidth={1.5} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onTrackAsAssignment(resource)}
            className={`text-xs font-medium px-3 min-h-9 xl:min-h-8 py-1.5 rounded-lg border transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${getTrackButtonStyles(courseColor, false)}`}
          >
            <Plus size={13} strokeWidth={1.5} className="shrink-0" />
            <span>{t('trackAsTask', lang)}</span>
          </button>
        )}

        <div className="flex items-center gap-3 shrink-0 ml-auto">
          <Link
            to={resourceDetailUrl}
            state={resourceNavState}
            data-testid={`resource-open-btn-${id}`}
            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--primary-bright)] min-h-9 xl:min-h-8 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <span>
              {linkedNoteCount > 0
                ? lang === 'en'
                  ? `Notes (${linkedNoteCount})`
                  : `โน้ต (${linkedNoteCount})`
                : lang === 'en'
                  ? 'Open'
                  : 'เปิดดู'}
            </span>
            <ChevronRight size={13} strokeWidth={1.5} className="shrink-0" />
          </Link>

          {safeGoogleLink && (
            <a
              href={safeGoogleLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[var(--primary-bright)] hover:underline font-medium min-h-9 xl:min-h-8 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>{t('viewOnClassroom', lang)}</span>
              <ExternalLink size={12} strokeWidth={1.5} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function CourseRow({ course, activeCount, totalAssignments, totalResources, isHidden, onSelect, onToggleVisibility, lang }) {
  return (
    <div
      className={`flex items-center gap-3 sm:gap-4 px-4 py-3 bg-[var(--surface)] border border-[var(--border)] rounded-xl transition-colors hover:border-[var(--border-strong)] group ${
        isHidden ? 'opacity-60' : ''
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex-1 min-w-0 flex items-center gap-3 sm:gap-4 text-left cursor-pointer rounded-lg py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
      >
        <div aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${getCourseDotClass(course.color)}`} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-[var(--text-muted)]">{course.code}</span>
            {activeCount > 0 && !isHidden && (
              <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-amber-500/12 text-amber-400 border border-amber-500/25 tabular-nums">
                {activeCount} {lang === 'en' ? 'active' : 'งานค้าง'}
              </span>
            )}
            {isHidden && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--app-bg)] text-[var(--text-muted)] border border-[var(--border)]">
                {t('hiddenLabel', lang)}
              </span>
            )}
          </div>
          <p className="text-sm font-medium text-[var(--text-heading)] truncate group-hover:text-[var(--primary-bright)] transition-colors">
            {course.name}
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-4 text-xs text-[var(--text-secondary)] font-mono tabular-nums shrink-0">
          <span className="flex items-center gap-1.5"><BookOpen aria-hidden="true" size={13} strokeWidth={1.5} className="text-[var(--text-muted)]" /> {totalAssignments}</span>
          <span className="flex items-center gap-1.5"><FileText aria-hidden="true" size={13} strokeWidth={1.5} className="text-[var(--text-muted)]" /> {totalResources}</span>
        </div>

        <div className="hidden md:flex items-center gap-1.5 text-xs text-[var(--text-secondary)] shrink-0 max-w-[160px]">
          <User aria-hidden="true" size={13} strokeWidth={1.5} className="text-[var(--text-muted)] shrink-0" />
          <span className="truncate">{course.instructor}</span>
        </div>
      </button>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onToggleVisibility(course.id); }}
          aria-label={isHidden ? t('showInDashboard', lang) : t('hideFromDashboard', lang)}
          aria-pressed={isHidden}
          className="w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          title={isHidden ? t('showInDashboard', lang) : t('hideFromDashboard', lang)}
        >
          {isHidden ? <EyeOff aria-hidden="true" size={15} strokeWidth={1.5} className="text-rose-400" /> : <Eye aria-hidden="true" size={15} strokeWidth={1.5} />}
        </button>
        <ChevronRight aria-hidden="true" size={15} strokeWidth={1.5} className="text-[var(--text-muted)] group-hover:text-[var(--primary-bright)] transition-colors pointer-events-none" />
      </div>
    </div>
  );
}

export default function Courses() {
  const { isLoggedIn, accessToken, profile, login } = useAuth();
  const { lang } = useSettings();
  const {
    courses, assignments, resources, topics, courseNotes = [],
    handleStatusChange, handleTrackAsAssignment, handleUntrackAssignment,
    handleAddCourseNote, handleUpdateCourseNote, handleDeleteCourseNote
  } = useClassroom();

  const {
    hiddenCourseIds, handleToggleCourseVisibility, handleToggleBulkCourses,
    isItemPinned = () => false, handleTogglePinItem
  } = useClassroomUI();

  const [driveSyncState, setDriveSyncState] = useState(syncManager.state);
  const [driveDirty, setDriveDirty] = useState(() => {
    const activeEmail = profile?.email || getActiveEmail();
    return activeEmail ? syncManager.isDirty(activeEmail) : false;
  });

  useEffect(() => {
    return syncManager.subscribe((nextState) => {
      setDriveSyncState(nextState);
      const activeEmail = profile?.email || getActiveEmail();
      setDriveDirty(activeEmail ? syncManager.isDirty(activeEmail) : false);
    });
  }, [profile?.email]);

  const handleRetryCloudSync = useCallback(() => {
    const email = profile?.email || getActiveEmail();
    const liveToken = getToken() || accessToken;
    if (!email) return;
    if (!liveToken) {
      login?.();
      return;
    }
    syncManager.executeSync(liveToken, email).catch(() => {});
  }, [accessToken, profile?.email, login]);

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const selectedCourseName = searchParams.get('selected');
  const activeTab = searchParams.get('tab') || 'resources';
  const selectedTopicId = searchParams.get('topic') || 'all';
  const highlightedId = searchParams.get('highlight') || '';
  const [viewMode, setViewMode] = usePersistentView('classroom_hub_courses_view', 'grid', searchParams.get('view'));
  const searchQuery = searchParams.get('q') || '';
  const [courseSearch, setCourseSearch] = useState('');
  const [showHidden, setShowHidden] = useState(false);

  const updateParams = useCallback((updates, replace = true) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      Object.entries(updates).forEach(([key, val]) => {
        if (!val || (key === 'tab' && val === 'resources') || (key === 'topic' && val === 'all') || (key === 'view' && val === 'grid')) {
          next.delete(key);
        } else {
          next.set(key, val);
        }
      });
      return next;
    }, { replace });
  }, [setSearchParams]);

  const handleSelectCourse = (courseName) => {
    setSearchParams(prev => {
      const next = new URLSearchParams();
      next.set('selected', courseName);
      const currentView = prev.get('view');
      if (currentView && currentView !== 'grid') next.set('view', currentView);
      return next;
    });
  };

  const handleBackToAllCourses = () => {
    if (location.state?.from && location.state.from !== '/courses') {
      navigate(location.state.from);
      return;
    }
    setSearchParams({});
  };

  const selectedCourseObj = courses.find(c => c.name === selectedCourseName) || { color: 'blue', name: selectedCourseName, code: '', instructor: '' };
  const themeColor = selectedCourseObj.color || 'blue';

  const visibleCourses = useMemo(() => courses.filter(c => !hiddenCourseIds.includes(c.id)), [courses, hiddenCourseIds]);
  const hiddenCourses = useMemo(() => courses.filter(c => hiddenCourseIds.includes(c.id)), [courses, hiddenCourseIds]);

  const filteredVisible = useMemo(() => {
    if (!searchQuery.trim()) return visibleCourses;
    const q = searchQuery.toLowerCase();
    return visibleCourses.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      (c.instructor && c.instructor.toLowerCase().includes(q))
    );
  }, [visibleCourses, searchQuery]);

  const filteredHidden = useMemo(() => {
    if (!searchQuery.trim()) return hiddenCourses;
    const q = searchQuery.toLowerCase();
    return hiddenCourses.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      (c.instructor && c.instructor.toLowerCase().includes(q))
    );
  }, [hiddenCourses, searchQuery]);

  const matchesCourseItem = useCallback((item, courseObj, courseName) => {
    if (courseObj?.id && item.courseId) {
      return item.courseId === courseObj.id;
    }
    return item.course === courseName;
  }, []);

  const getActiveCount = (course) => {
    return assignments.filter(a => a.status !== 'done' && a.status !== 'read' && matchesCourseItem(a, course, course.name)).length;
  };

  const courseAssignments = assignments.filter((a) => matchesCourseItem(a, selectedCourseObj, selectedCourseName));
  const courseResources = resources.filter((r) => matchesCourseItem(r, selectedCourseObj, selectedCourseName));
  const selectedCourseNotes = courseNotes.filter((n) => matchesCourseItem(n, selectedCourseObj, selectedCourseName));
  const courseTopics = topics ? topics.filter(tItem => tItem.courseId === selectedCourseObj.id) : [];

  const knownTopicIds = new Set(courseTopics.map(tItem => tItem.id));

  const filterCourseItems = (items) => {
    let result = items;
    if (selectedTopicId === 'none') {
      result = result.filter(item => !item.topicId || !knownTopicIds.has(item.topicId));
    } else if (selectedTopicId !== 'all') {
      result = result.filter(item => item.topicId === selectedTopicId);
    }
    if (courseSearch.trim()) {
      const q = courseSearch.toLowerCase();
      result = result.filter(item =>
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.description || '').toLowerCase().includes(q)
      );
    }
    return result;
  };

  const groupItemsByTopic = (items) => {
    const grouped = {};
    const filteredItems = filterCourseItems(items);
    grouped['none'] = filteredItems.filter(item => !item.topicId || !knownTopicIds.has(item.topicId));

    courseTopics.forEach(topic => {
      const itemsInTopic = filteredItems.filter(item => item.topicId === topic.id);
      if (itemsInTopic.length > 0) {
        grouped[topic.id] = itemsInTopic;
      }
    });

    return grouped;
  };

  const renderCourseCard = (course, isHidden) => {
    const activeCount = getActiveCount(course);
    const totalAssignments = assignments.filter(a => matchesCourseItem(a, course, course.name)).length;
    const totalResources = resources.filter(r => matchesCourseItem(r, course, course.name)).length;

    return (
      <div
        key={course.id}
        className={`bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-xl relative overflow-hidden flex flex-col justify-between group transition-colors ${
          isHidden ? 'opacity-60' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectCourse(course.name)}
          className="p-4 sm:p-5 flex-1 space-y-3 text-left w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-2 font-mono text-[11px]">
              <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${getCourseDotClass(course.color)}`} />
              <span>{course.code || 'COURSE'}</span>
            </span>
            <div>
              {isHidden ? (
                <span className="bg-[var(--app-bg)] text-[var(--text-muted)] border border-[var(--border)] px-2 py-0.5 rounded text-[11px]">
                  {t('hiddenLabel', lang)}
                </span>
              ) : activeCount > 0 ? (
                <span className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums ${getCourseBadgeColor(course.color)}`}>
                  {t('activeCount', lang, { count: activeCount })}
                </span>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-medium text-[15px] text-[var(--text-heading)] group-hover:text-[var(--primary-bright)] transition-colors leading-snug truncate" title={course.name}>
              {course.name}
            </h3>
            <div className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] font-mono tabular-nums">
              <span className="flex items-center gap-1"><BookOpen aria-hidden="true" size={13} strokeWidth={1.5} className="text-[var(--text-muted)]" /> {t('assignmentsCountShort', lang, { count: totalAssignments })}</span>
              <span aria-hidden="true" className="text-[var(--text-muted)]">•</span>
              <span className="flex items-center gap-1"><FileText aria-hidden="true" size={13} strokeWidth={1.5} className="text-[var(--text-muted)]" /> {t('postsMaterialsCount', lang, { count: totalResources })}</span>
            </div>
          </div>
        </button>

        <div className="px-4 sm:px-5 py-3 border-t border-[var(--border)] bg-[var(--app-bg)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] min-w-0">
            <User aria-hidden="true" size={13} strokeWidth={1.5} className="text-[var(--text-muted)] shrink-0" />
            <span className="truncate">{course.instructor}</span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleCourseVisibility(course.id);
            }}
            aria-label={isHidden ? t('showInDashboard', lang) : t('hideFromDashboard', lang)}
            aria-pressed={isHidden}
            className="w-11 h-11 sm:w-8 sm:h-8 -my-1.5 sm:my-0 flex items-center justify-center rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            title={isHidden ? t('showInDashboard', lang) : t('hideFromDashboard', lang)}
          >
            {isHidden ? <EyeOff aria-hidden="true" size={15} strokeWidth={1.5} className="text-rose-400" /> : <Eye aria-hidden="true" size={15} strokeWidth={1.5} />}
          </button>
        </div>
      </div>
    );
  };

  const renderCourseCollection = (courseList, isHidden, emptyNode) => {
    if (courseList.length === 0) {
      return emptyNode;
    }

    if (viewMode === 'grid') {
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {courseList.map((course) => renderCourseCard(course, isHidden))}
        </div>
      );
    }

    return (
      <div className="space-y-2">
        {courseList.map((course) => (
          <CourseRow
            key={course.id}
            course={course}
            activeCount={getActiveCount(course)}
            totalAssignments={assignments.filter(a => matchesCourseItem(a, course, course.name)).length}
            totalResources={resources.filter(r => matchesCourseItem(r, course, course.name)).length}
            isHidden={isHidden}
            onSelect={() => handleSelectCourse(course.name)}
            onToggleVisibility={handleToggleCourseVisibility}
            lang={lang}
          />
        ))}
      </div>
    );
  };

  if (selectedCourseName) {
    return (
      <div className="space-y-6">
        <PageHeader
          backAction={
            <button
              type="button"
              onClick={handleBackToAllCourses}
              data-testid="course-back-button"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] px-3 h-8 rounded-lg cursor-pointer transition-colors"
            >
              <ArrowLeft size={14} strokeWidth={1.5} />
              <span>
                {location.state?.from === '/'
                  ? t('backToHome', lang)
                  : (lang === 'en' ? 'Back to All Courses' : 'กลับไปที่รายวิชาทั้งหมด')}
              </span>
            </button>
          }
          breadcrumbs={[
            { label: t('courses', lang), onClick: () => setSearchParams({}) },
            { label: selectedCourseObj.code || (lang === 'en' ? 'Course Details' : 'รายละเอียดรายวิชา') }
          ]}
          title={selectedCourseObj.name}
          description={
            selectedCourseObj.instructor
              ? `${t('instructorLabel', lang)} ${selectedCourseObj.instructor}`
              : undefined
          }
          icon={BookOpen}
          meta={
            selectedCourseObj.code ? (
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-lg ${getCourseBadgeColor(selectedCourseObj.color)}`}>
                {selectedCourseObj.code}
              </span>
            ) : null
          }
          actions={
            <>
              {location.state?.from && location.state.from !== '/courses' && (
                <button
                  type="button"
                  onClick={() => setSearchParams({})}
                  className="text-xs font-medium text-[var(--primary-bright)] hover:underline cursor-pointer px-2 py-1"
                >
                  {lang === 'en' ? 'View All Courses' : 'ดูรายวิชาทั้งหมด'}
                </button>
              )}
            </>
          }
        />

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex bg-[var(--surface)] border border-[var(--border)] p-1 rounded-xl w-full lg:w-fit max-w-full overflow-x-auto gap-1 select-none">
              <button
                type="button"
                onClick={() => updateParams({ tab: 'resources' })}
                className={`px-3 sm:px-4 min-h-9 xl:min-h-8 rounded-lg text-xs flex items-center gap-2 transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${getTabStyles(themeColor, activeTab === 'resources')}`}
              >
                <Megaphone size={14} strokeWidth={1.5} />
                <span>{t('announcementsMaterialsTab', lang)}</span>
                <span className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded border font-medium ${getTabBadgeStyles(themeColor, activeTab === 'resources')}`}>
                  {courseResources.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => updateParams({ tab: 'assignments' })}
                className={`px-3 sm:px-4 min-h-9 xl:min-h-8 rounded-lg text-xs flex items-center gap-2 transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${getTabStyles(themeColor, activeTab === 'assignments')}`}
              >
                <BookOpen size={14} strokeWidth={1.5} />
                <span>{t('assignmentsTab', lang)}</span>
                <span className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded border font-medium ${getTabBadgeStyles(themeColor, activeTab === 'assignments')}`}>
                  {courseAssignments.length}
                </span>
              </button>
              <button
                type="button"
                data-testid="course-notes-tab"
                onClick={() => updateParams({ tab: 'notes' })}
                className={`px-3 sm:px-4 min-h-9 xl:min-h-8 rounded-lg text-xs flex items-center gap-2 transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${getTabStyles(themeColor, activeTab === 'notes')}`}
              >
                <FileText size={14} strokeWidth={1.5} />
                <span>{lang === 'en' ? 'Notes' : 'โน้ตสรุป'}</span>
                <span className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded border font-medium ${getTabBadgeStyles(themeColor, activeTab === 'notes')}`}>
                  {selectedCourseNotes.length}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2 w-full lg:w-auto shrink-0">
              <div className="relative flex-1 lg:flex-none">
                <Search size={14} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  aria-label={t('searchInCoursePlaceholder', lang)}
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder={t('searchInCoursePlaceholder', lang)}
                  className="bg-[var(--app-bg)] border border-[var(--border)] rounded-lg pl-9 pr-3 min-h-10 xl:min-h-0 xl:h-9 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] w-full lg:w-52 xl:w-56"
                />
              </div>

              <div className="flex items-center bg-[var(--surface)] border border-[var(--border)] rounded-lg p-1 gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => { setViewMode('grid'); updateParams({ view: 'grid' }); }}}
                  className={`w-9 h-9 xl:w-7 xl:h-7 rounded transition-colors cursor-pointer flex items-center justify-center ${
                    viewMode === 'grid'
                      ? 'bg-[var(--surface-elevated)] text-[var(--primary-bright)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                  title={lang === 'en' ? 'Grid view' : 'แบบตาราง'}
                >
                  <LayoutGrid size={15} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={() => { setViewMode('list'); updateParams({ view: 'list' }); }}}
                  className={`w-9 h-9 xl:w-7 xl:h-7 rounded transition-colors cursor-pointer flex items-center justify-center ${
                    viewMode === 'list'
                      ? 'bg-[var(--surface-elevated)] text-[var(--primary-bright)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                  title={lang === 'en' ? 'List view' : 'แบบรายการ'}
                >
                  <List size={15} strokeWidth={1.5} />
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            {activeTab !== 'notes' && courseTopics.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] px-1">
                  <Filter size={14} strokeWidth={1.5} className="text-[var(--primary-bright)]" />
                  <span>{lang === 'en' ? 'Topics' : 'หัวข้อ'}</span>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => updateParams({ topic: 'all' })}
                    className={`shrink-0 px-3 h-8 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 border cursor-pointer ${
                      selectedTopicId === 'all'
                        ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                        : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-heading)]'
                    }`}
                  >
                    <FolderOpen size={14} strokeWidth={1.5} />
                    <span>{lang === 'en' ? 'All' : 'ทั้งหมด'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateParams({ topic: 'none' })}
                    className={`shrink-0 px-3 h-8 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 border cursor-pointer ${
                      selectedTopicId === 'none'
                        ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                        : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-heading)]'
                    }`}
                  >
                    <Hash size={14} strokeWidth={1.5} />
                    <span>{lang === 'en' ? 'No Topic' : 'ไม่มีหัวข้อ'}</span>
                  </button>
                  {courseTopics.map(topic => (
                    <button
                      type="button"
                      key={topic.id}
                      onClick={() => updateParams({ topic: topic.id })}
                      className={`shrink-0 px-3 h-8 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 border cursor-pointer ${
                        selectedTopicId === topic.id
                          ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                          : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-heading)]'
                      }`}
                    >
                      <Hash size={14} strokeWidth={1.5} />
                      <span>{topic.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'notes' ? (() => {
              const filteredNotes = courseSearch.trim()
                ? selectedCourseNotes.filter((n) => {
                    const q = courseSearch.toLowerCase();
                    return (
                      String(n.title || '').toLowerCase().includes(q) ||
                      String(n.content || '').toLowerCase().includes(q)
                    );
                  })
                : selectedCourseNotes;
              return (
                <CourseNotesTab
                  course={selectedCourseObj}
                  notes={filteredNotes}
                  onAddNote={handleAddCourseNote}
                  onUpdateNote={handleUpdateCourseNote}
                  onDeleteNote={handleDeleteCourseNote}
                  lang={lang}
                  viewMode={viewMode}
                />
              );
            })() : activeTab === 'assignments' ? (() => {
              const filteredAll = filterCourseItems(courseAssignments);
              const pinnedAssignments = filteredAll.filter(item => isItemPinned(item.id));
              const unpinnedAssignments = courseAssignments.filter(item => !isItemPinned(item.id));
              const grouped = groupItemsByTopic(unpinnedAssignments);
              const hasAnyFiltered = pinnedAssignments.length > 0 || Object.values(grouped).some(arr => arr.length > 0);
              return (
                <div className="space-y-6">
                  {courseAssignments.length > 0 && hasAnyFiltered ? (
                    <>
                      {pinnedAssignments.length > 0 && (
                        <div className="space-y-3 bg-[var(--surface)] border border-[var(--border-strong)] rounded-xl p-4">
                          <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                            <Pin size={14} strokeWidth={1.5} className="text-amber-400 fill-amber-400/25" />
                            <span>
                              {lang === 'en'
                                ? `Pinned Assignments (${pinnedAssignments.length})`
                                : `งานที่ปักหมุดไว้ (${pinnedAssignments.length})`}
                            </span>
                          </div>
                          <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4' : 'flex flex-col gap-3'}>
                            {pinnedAssignments.map((assignment) => (
                              <AssignmentCard
                                key={assignment.id}
                                assignment={assignment}
                                onStatusChange={handleStatusChange}
                                lang={lang}
                                viewMode={viewMode}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                      {Object.entries(grouped).map(([topicId, items]) => {
                        if (items.length === 0) return null;
                        const topicName = topicId === 'none'
                          ? (lang === 'en' ? 'Other Assignments' : 'งานอื่นๆ')
                          : courseTopics.find(tItem => tItem.id === topicId)?.name || 'Topic';

                        return (
                          <div key={topicId} className="space-y-3">
                            {(topicId !== 'none' || courseTopics.length > 0) && (
                              <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                                <Hash size={15} strokeWidth={1.5} className="text-[var(--primary-bright)]" />
                                <h4 className="text-sm font-medium text-[var(--text-heading)]">{topicName}</h4>
                                <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)] bg-[var(--app-bg)] px-2 py-0.5 rounded ml-auto border border-[var(--border)]">
                                  {items.length} {lang === 'en' ? 'Items' : 'รายการ'}
                                </span>
                              </div>
                            )}
                            <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4' : 'flex flex-col gap-3'}>
                              {items.map((assignment) => (
                                <AssignmentCard
                                  key={assignment.id}
                                  assignment={assignment}
                                  onStatusChange={handleStatusChange}
                                  lang={lang}
                                  viewMode={viewMode}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </>
                  ) : (
                    <div className="bg-[var(--surface)] border border-[var(--border)] border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center text-[var(--text-secondary)] text-xs gap-3">
                      <BookOpen size={24} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                      <span>
                        {courseAssignments.length > 0
                          ? (lang === 'en' ? 'No assignments match the selected topic or search.' : 'ไม่พบงานในหัวข้อหรือคำค้นหานี้')
                          : t('noTasksCourse', lang)}
                      </span>
                      {(selectedTopicId !== 'all' || courseSearch) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCourseSearch('');
                            updateParams({ topic: 'all' });
                          }}
                          className="text-xs font-medium text-[var(--primary-bright)] hover:underline cursor-pointer"
                        >
                          {t('clearFilters', lang)}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })() : (() => {
              const filteredAll = filterCourseItems(courseResources);
              const pinnedResources = filteredAll.filter(item => isItemPinned(item.id));
              const unpinnedResources = courseResources.filter(item => !isItemPinned(item.id));
              const grouped = groupItemsByTopic(unpinnedResources);
              const hasAnyFiltered = pinnedResources.length > 0 || Object.values(grouped).some(arr => arr.length > 0);
              return (
                <div className="space-y-6">
                  {courseResources.length > 0 && hasAnyFiltered ? (
                    <>
                      {pinnedResources.length > 0 && (
                        <div className="space-y-3 bg-[var(--surface)] border border-[var(--border-strong)] rounded-xl p-4">
                          <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                            <Pin size={14} strokeWidth={1.5} className="text-amber-400 fill-amber-400/25" />
                            <span>
                              {lang === 'en'
                                ? `Pinned Posts & Materials (${pinnedResources.length})`
                                : `ปักหมุดไว้ (${pinnedResources.length})`}
                            </span>
                          </div>
                          <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4' : 'flex flex-col gap-3'}>
                            {pinnedResources.map((resource) => (
                              <ResourceCard
                                key={resource.id}
                                resource={resource}
                                assignments={assignments}
                                onTrackAsAssignment={handleTrackAsAssignment}
                                onUntrackAssignment={handleUntrackAssignment}
                                isPinned={true}
                                onTogglePin={handleTogglePinItem}
                                courseColor={themeColor}
                                lang={lang}
                                viewMode={viewMode}
                                isHighlighted={highlightedId && String(resource.id) === String(highlightedId)}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                      {Object.entries(grouped).map(([topicId, items]) => {
                        if (items.length === 0) return null;
                        const topicName = topicId === 'none'
                          ? (lang === 'en' ? 'Other Resources' : 'สื่ออื่นๆ')
                          : courseTopics.find(tItem => tItem.id === topicId)?.name || 'Topic';

                        return (
                          <div key={topicId} className="space-y-3">
                            {(topicId !== 'none' || courseTopics.length > 0) && (
                              <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                                <Hash size={15} strokeWidth={1.5} className="text-[var(--primary-bright)]" />
                                <h4 className="text-sm font-medium text-[var(--text-heading)]">{topicName}</h4>
                                <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)] bg-[var(--app-bg)] px-2 py-0.5 rounded ml-auto border border-[var(--border)]">
                                  {items.length} {lang === 'en' ? 'Items' : 'รายการ'}
                                </span>
                              </div>
                            )}
                            <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4' : 'flex flex-col gap-3'}>
                              {items.map((resource) => (
                                <ResourceCard
                                  key={resource.id}
                                  resource={resource}
                                  assignments={assignments}
                                  courseNotes={selectedCourseNotes}
                                  fromUrl={`${location.pathname}${location.search}`}
                                  onTrackAsAssignment={handleTrackAsAssignment}
                                  onUntrackAssignment={handleUntrackAssignment}
                                  isPinned={isItemPinned(resource.id)}
                                  onTogglePin={handleTogglePinItem}
                                  courseColor={themeColor}
                                  lang={lang}
                                  viewMode={viewMode}
                                  isHighlighted={highlightedId && String(resource.id) === String(highlightedId)}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </>
                  ) : (
                    <div className="bg-[var(--surface)] border border-[var(--border)] border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center text-[var(--text-secondary)] text-xs gap-3">
                      <Megaphone size={24} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                      <span>
                        {courseResources.length > 0
                          ? (lang === 'en' ? 'No posts match the selected topic or search.' : 'ไม่พบประกาศหรือเอกสารในหัวข้อหรือคำค้นหานี้')
                          : t('noAnnouncementsCourse', lang)}
                      </span>
                      {(selectedTopicId !== 'all' || courseSearch) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCourseSearch('');
                            updateParams({ topic: 'all' });
                          }}
                          className="text-xs font-medium text-[var(--primary-bright)] hover:underline cursor-pointer"
                        >
                          {t('clearFilters', lang)}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title={t('enrolledCoursesTitle', lang)}
        description={t('enrolledCoursesDesc', lang)}
        icon={BookOpen}
      />

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3">
        <div className="relative flex-1 w-full sm:max-w-md">
          <Search size={15} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => updateParams({ q: e.target.value })}
            placeholder={lang === 'en' ? 'Search courses by name, code, or instructor' : 'ค้นหาวิชาจากชื่อ รหัส หรืออาจารย์'}
            className="w-full pl-9 pr-4 h-9 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] transition-colors"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          {isLoggedIn && (driveSyncState === 'queued' || driveSyncState === 'uploading') && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-xl bg-[var(--app-bg)] border border-[var(--border)] text-[var(--text-secondary)]">
              <RefreshCw size={12} className="animate-spin text-[var(--primary-bright)]" />
              <span>{lang === 'en' ? 'Saving to Cloud...' : 'กำลังซิงค์ขึ้น Cloud...'}</span>
            </span>
          )}
          {isLoggedIn && driveSyncState === 'success' && !driveDirty && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <Cloud size={12} />
              <span>{lang === 'en' ? 'Synced across devices' : 'ซิงค์ข้ามอุปกรณ์แล้ว'}</span>
            </span>
          )}
          {isLoggedIn && (driveSyncState === 'failed' || (driveDirty && driveSyncState === 'idle')) && (
            <button
              type="button"
              onClick={handleRetryCloudSync}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
            >
              <AlertCircle size={12} />
              <span>{lang === 'en' ? 'Retry Cloud Sync' : 'ซิงค์ขึ้น Cloud อีกครั้ง'}</span>
            </button>
          )}

          <div className="flex items-center bg-[var(--app-bg)] border border-[var(--border)] rounded-xl p-0.5 shrink-0 ml-auto sm:ml-0">
          <button
            type="button"
            onClick={() => { setViewMode('grid'); updateParams({ view: 'grid' }); }}}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center ${
              viewMode === 'grid'
                ? 'bg-[var(--primary-active)]/70 text-[var(--primary-bright)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title={lang === 'en' ? 'Grid view' : 'แบบตาราง'}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            type="button"
            onClick={() => { setViewMode('list'); updateParams({ view: 'list' }); }}}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center ${
              viewMode === 'list'
                ? 'bg-[var(--primary-active)]/70 text-[var(--primary-bright)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title={lang === 'en' ? 'List view' : 'แบบรายการ'}
          >
            <List size={15} />
          </button>
        </div>
        </div>
      </div>

      <section className="space-y-4">
        <SectionHeader
          title={lang === 'en' ? 'Active Courses' : 'วิชาที่แสดง'}
          dotClass="bg-[var(--success)]"
          count={filteredVisible.length}
        />

        {renderCourseCollection(
          filteredVisible,
          false,
          <div className="bg-[var(--surface)] border border-[var(--border)] border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center text-[var(--text-secondary)] text-xs">
            <Search size={22} strokeWidth={1.5} className="text-[var(--text-muted)] mb-2" />
            {searchQuery
              ? (lang === 'en' ? 'No courses match your search.' : 'ไม่พบวิชาที่ตรงกับคำค้นหา')
              : (lang === 'en' ? 'No active courses.' : 'ไม่มีวิชาที่แสดง')}
          </div>
        )}
      </section>

      {hiddenCourses.length > 0 && (
        <section className="space-y-3">
          <button
            type="button"
            onClick={() => setShowHidden(!showHidden)}
            className="flex items-center gap-2 group cursor-pointer w-full"
          >
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[var(--text-muted)]" />
              <h2 className="text-sm font-semibold text-[var(--text-secondary)] group-hover:text-[var(--text-heading)] transition-colors">
                {lang === 'en' ? 'Hidden Courses' : 'วิชาที่ซ่อน'}
              </h2>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">({filteredHidden.length})</span>
            </div>
            <div className="flex-1 h-px bg-[var(--border)]" />
            {showHidden ? (
              <ChevronUp size={14} className="text-[var(--text-muted)] shrink-0" />
            ) : (
              <ChevronDown size={14} className="text-[var(--text-muted)] shrink-0" />
            )}
          </button>

          {showHidden && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => handleToggleBulkCourses([], false)}
                  className="text-xs font-medium text-[var(--primary-bright)] hover:underline cursor-pointer bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5"
                >
                  <Eye size={12} />
                  <span>{t('showAll', lang)}</span>
                </button>
              </div>

              {renderCourseCollection(
                filteredHidden,
                true,
                <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 text-center text-[var(--text-secondary)] text-xs">
                  {lang === 'en' ? 'No hidden courses match your search.' : 'ไม่พบวิชาที่ซ่อนที่ตรงกับคำค้นหา'}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
