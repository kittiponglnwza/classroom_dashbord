import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Courses from '../../src/pages/Courses';
import ResourceDetail from '../../src/pages/ResourceDetail';
import AssignmentDetail from '../../src/pages/AssignmentDetail';
import { AuthProvider } from '../../src/contexts/AuthContext';
import { SettingsProvider } from '../../src/contexts/SettingsContext';
import { ClassroomContext } from '../../src/contexts/ClassroomContext';
import { ClassroomUIContext } from '../../src/contexts/ClassroomUIContext';
import { setActiveEmail, saveToken, saveProfile } from '../../src/utils/storage';

const EMAIL = 'student@email.kmutnb.ac.th';

const mockCourse = {
  id: 'c-genai',
  name: '040613708 Generative AI',
  code: '040613708',
  instructor: 'Dr. AI',
  color: 'emerald',
};

const mockResource = {
  id: 'res-w1',
  title: 'Week 1: Introduction to Generative AI',
  description: 'Slides and reading list for Week 1.',
  type: 'announcement',
  course: mockCourse.name,
  courseId: mockCourse.id,
  courseCode: mockCourse.code,
  courseColor: mockCourse.color,
  creationTime: '2026-11-27T08:09:00.000Z',
  googleLink: 'https://classroom.google.com/c/genai/p/res-w1',
  attachments: [
    {
      name: 'GENAI-2026-W01-Intro-to-GenAI.pdf',
      link: 'https://drive.google.com/file/d/drivefile123/view',
      driveFileId: 'drivefile123',
      type: 'Google Drive File',
    },
  ],
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
}

function InteractiveTestHarness({ initialEntries, initialNotes = [] }) {
  const [courseNotes, setCourseNotes] = useState(initialNotes);
  const [assignments, setAssignments] = useState([]);
  const [pinned, setPinned] = useState([]);

  const handleAddCourseNote = (note) => {
    const created = {
      id: `cnote-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: '2026-11-29T10:00:00.000Z',
      updatedAt: '2026-11-29T10:00:00.000Z',
      ...note,
    };
    setCourseNotes((prev) => [created, ...prev]);
    return created;
  };

  const handleUpdateCourseNote = (id, patch) => {
    setCourseNotes((prev) =>
      prev.map((n) => (String(n.id) === String(id) ? { ...n, ...patch, updatedAt: '2026-11-29T10:05:00.000Z' } : n))
    );
  };

  const handleDeleteCourseNote = (id) => {
    setCourseNotes((prev) => prev.filter((n) => String(n.id) !== String(id)));
  };

  const handleTrackAsAssignment = (res) => {
    setAssignments((prev) => [
      {
        id: 'assign-tracked-1',
        title: res.title,
        course: res.course,
        courseId: res.courseId,
        courseCode: res.courseCode,
        courseColor: res.courseColor,
        status: 'todo',
        points: 100,
        dueDate: '',
        description: res.description,
        attachments: res.attachments,
        parentResourceId: res.id,
      },
      ...prev,
    ]);
  };

  const handleUntrackAssignment = (resId) => {
    setAssignments((prev) => prev.filter((a) => String(a.parentResourceId) !== String(resId)));
  };

  const classroomValue = {
    courses: [mockCourse],
    assignments,
    resources: [mockResource],
    topics: [],
    courseNotes,
    schedule: [],
    isSyncing: false,
    lastSyncTime: null,
    syncClassroom: vi.fn(),
    handleStatusChange: vi.fn(),
    handleNotesChange: vi.fn(),
    handleDueDateChange: vi.fn(),
    handleTrackAsAssignment,
    handleUntrackAssignment,
    handleAddCourseNote,
    handleUpdateCourseNote,
    handleDeleteCourseNote,
  };

  const uiValue = {
    visibleCourses: [mockCourse],
    visibleAssignments: assignments,
    visibleResources: [mockResource],
    hiddenCourseIds: [],
    pinnedItemIds: pinned,
    isItemPinned: (id) => pinned.includes(String(id)),
    handleTogglePinItem: (id) =>
      setPinned((prev) => (prev.includes(String(id)) ? prev.filter((x) => x !== String(id)) : [String(id), ...prev])),
    handleToggleCourseVisibility: vi.fn(),
    handleToggleBulkCourses: vi.fn(),
  };

  return (
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <SettingsProvider>
          <ClassroomContext.Provider value={classroomValue}>
            <ClassroomUIContext.Provider value={uiValue}>
              <LocationProbe />
              <Routes>
                <Route path="/courses" element={<Courses />} />
                <Route path="/resources/:id" element={<ResourceDetail />} />
                <Route path="/assignments/:id" element={<AssignmentDetail />} />
              </Routes>
            </ClassroomUIContext.Provider>
          </ClassroomContext.Provider>
        </SettingsProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Direct ResourceDetail Navigation & 2-Way Synced Course Study Notes', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setActiveEmail(EMAIL);
    saveToken('tok-res', 3600);
    saveProfile({ name: 'Student', email: EMAIL }, EMAIL);
    localStorage.setItem('classroom_hub_language', 'en');
    localStorage.setItem(`classroom_hub_${EMAIL}_language`, 'en');
  });

  it('opens Announcement directly from Courses without Track as Task and hides fake 100-point grade boxes', () => {
    render(
      <InteractiveTestHarness
        initialEntries={[`/courses?selected=${encodeURIComponent(mockCourse.name)}&tab=resources`]}
      />
    );

    fireEvent.click(screen.getByTestId('resource-title-link-res-w1'));

    expect(screen.getByTestId('loc').textContent).toBe('/resources/res-w1');
    expect(screen.getByText('Slides and reading list for Week 1.')).toBeInTheDocument();
    expect(screen.getByText('GENAI-2026-W01-Intro-to-GenAI.pdf')).toBeInTheDocument();
    // Must NOT show fake task grade/countdown boxes on an announcement!
    expect(screen.queryByText(/Grade Weight/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/100 Points/i)).not.toBeInTheDocument();

    // Back returns cleanly to the course resources tab
    fireEvent.click(screen.getByTestId('resource-back-button'));
    expect(screen.getByTestId('loc').textContent).toContain('/courses?selected=');
  });

  it('syncs notes written on ResourceDetail 2-way with the Course Notes tab and supports interactive checklists', () => {
    render(<InteractiveTestHarness initialEntries={['/resources/res-w1']} />);

    const textarea = screen.getByLabelText(/Personal Notes/i);
    fireEvent.change(textarea, {
      target: { value: '## Week 1 Notes\n- [ ] Review attention mechanism\n- [ ] Read paper' },
    });
    fireEvent.blur(textarea);

    // Switch to Preview mode and click the first interactive checkbox!
    fireEvent.click(screen.getByTestId('notes-toggle-preview'));
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(checkboxes[0]);
    expect(screen.getAllByRole('checkbox')[0]).toHaveAttribute('aria-checked', 'true');

    // Switch to the Course Notes tab inside the panel -> note is immediately synced there!
    fireEvent.click(screen.getByTestId('notes-tab-course'));
    expect(screen.getByTestId('panel-course-notes-list').textContent).toContain('Week 1: Introduction to Generative AI');
    expect(screen.getByTestId('panel-course-notes-list').textContent).toContain('Review attention mechanism');

    // Navigate to the full Course Notes tab on Courses page -> exact same note & checked state appears!
    fireEvent.click(screen.getByRole('link', { name: /Open tab/i }));
    expect(screen.getByTestId('loc').textContent).toContain('tab=notes');
    expect(screen.getByText('Review attention mechanism')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')[0]).toHaveAttribute('aria-checked', 'true');
  });

  it('surfaces linked AI summaries for the same resource inside StudyNotesPanel under This Post', () => {
    const aiNote = {
      id: 'ai-note-1',
      courseId: mockCourse.id,
      course: mockCourse.name,
      courseCode: mockCourse.code,
      title: 'GENAI-2026-W01-Intro-to-GenAI.pdf',
      content: '**Key takeaway:** Transformers use self-attention.',
      source: 'ai',
      sourceResourceId: 'res-w1',
      sourceTitle: mockResource.title,
      createdAt: '2026-11-29T09:00:00.000Z',
      updatedAt: '2026-11-29T09:00:00.000Z',
    };

    render(<InteractiveTestHarness initialEntries={['/resources/res-w1']} initialNotes={[aiNote]} />);

    const linkedSection = screen.getByTestId('linked-extra-notes');
    expect(linkedSection.textContent).toContain('AI Summary');
    expect(linkedSection.textContent).toContain('Transformers use self-attention.');
  });
});
