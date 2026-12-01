import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { GoogleRepository } from '../../src/repositories/GoogleRepository';
import { ClassroomService } from '../../src/services/ClassroomService';
import { httpClient } from '../../src/utils/httpClient';
import {
  setActiveEmail,
  saveProfile,
  saveAssignments,
  syncClassroomAssignments
} from '../../src/utils/storage';
import { AuthProvider } from '../../src/contexts/AuthContext';
import { SettingsProvider } from '../../src/contexts/SettingsContext';
import { ClassroomContext } from '../../src/contexts/ClassroomContext';
import { ClassroomUIContext } from '../../src/contexts/ClassroomUIContext';
import AssignmentDetail from '../../src/pages/AssignmentDetail';

const EMAIL = 'student@kmutnb.ac.th';

function renderAssignmentDetail(assignment, { lang = 'en', syncClassroom = vi.fn(), isSyncing = false } = {}) {
  localStorage.setItem('classroom_hub_language', lang);
  localStorage.setItem(`classroom_hub_${EMAIL}_language`, lang);

  const courses = [{ id: 'c-iot', name: 'IoT CS', code: '1-2', color: 'purple' }];
  const classroomValue = {
    assignments: [assignment],
    courses,
    resources: [],
    schedule: [],
    topics: [],
    courseNotes: [],
    isSyncing,
    syncClassroom,
    handleStatusChange: vi.fn(),
    handleNotesChange: vi.fn(),
    handleDueDateChange: vi.fn(),
    handleUpdateAssignment: vi.fn(),
    handleDeleteAssignment: vi.fn(),
    handleAddCourseNote: vi.fn(),
    handleUpdateCourseNote: vi.fn(),
    handleDeleteCourseNote: vi.fn()
  };

  const uiValue = {
    visibleCourses: courses,
    visibleAssignments: [assignment],
    visibleResources: [],
    hiddenCourseIds: []
  };

  return render(
    <MemoryRouter initialEntries={[`/assignments/${assignment.id}`]}>
      <AuthProvider>
        <SettingsProvider>
          <ClassroomContext.Provider value={classroomValue}>
            <ClassroomUIContext.Provider value={uiValue}>
              <Routes>
                <Route path="/assignments/:id" element={<AssignmentDetail />} />
              </Routes>
            </ClassroomUIContext.Provider>
          </ClassroomContext.Provider>
        </SettingsProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Student Submissions (Your Work)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    setActiveEmail(EMAIL);
    saveProfile({ name: 'TopZ', email: EMAIL }, EMAIL);
  });

  it('requests full submission attachment, grade, and answer fields from Google Classroom API', async () => {
    const reqSpy = vi.spyOn(httpClient, 'request').mockResolvedValue({ studentSubmissions: [] });

    await GoogleRepository.fetchSubmissions('tok-123', 'course-1');

    expect(reqSpy).toHaveBeenCalledTimes(1);
    const decodedUrl = decodeURIComponent(reqSpy.mock.calls[0][0]);
    expect(decodedUrl).toContain('studentSubmissions(');
    expect(decodedUrl).toContain('assignmentSubmission(attachments(driveFile(id,title,alternateLink),link(title,url),youTubeVideo(title,alternateLink),form(title,formUrl,responseUrl)))');
    expect(decodedUrl).toContain('shortAnswerSubmission(answer)');
    expect(decodedUrl).toContain('multipleChoiceSubmission(answer)');
    expect(decodedUrl).toContain('assignedGrade');
    expect(decodedUrl).toContain('late');
    expect(decodedUrl).toContain('updateTime');
    expect(decodedUrl).toContain('alternateLink');
    expect(decodedUrl).toContain('nextPageToken');
  });

  it('maps Drive files, links, YouTube videos, forms, grades, and answers in ClassroomService', async () => {
    vi.spyOn(GoogleRepository, 'fetchCourses').mockResolvedValue([
      { id: 'c1', name: 'IoT CS', section: '1-2', courseState: 'ACTIVE' }
    ]);
    vi.spyOn(GoogleRepository, 'fetchCoursework').mockResolvedValue([
      { id: 'cw-1', title: 'Traffic Light Lab', maxPoints: 100, alternateLink: 'https://classroom.google.com/c/1/a/1' },
      { id: 'cw-2', title: 'Short Quiz', maxPoints: 10, alternateLink: 'https://classroom.google.com/c/1/a/2' }
    ]);
    vi.spyOn(GoogleRepository, 'fetchSubmissions').mockResolvedValue([
      {
        courseWorkId: 'cw-1',
        state: 'RETURNED',
        late: true,
        assignedGrade: 95,
        updateTime: '2026-12-01T08:00:00.000Z',
        alternateLink: 'https://classroom.google.com/c/1/a/1/submissions/by-status/me',
        courseWorkType: 'ASSIGNMENT',
        assignmentSubmission: {
          attachments: [
            {
              driveFile: {
                id: 'drive-abc1234567',
                title: 'traffic_light_circuit.pdf',
                alternateLink: 'https://drive.google.com/file/d/drive-abc1234567/view'
              }
            },
            {
              link: {
                title: 'Tinkercad Circuit',
                url: 'https://www.tinkercad.com/things/demo'
              }
            },
            {
              youTubeVideo: {
                title: 'Demo Video',
                alternateLink: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
              }
            },
            {
              link: {
                title: 'Malicious Link',
                url: 'javascript:alert(1)'
              }
            }
          ]
        }
      },
      {
        courseWorkId: 'cw-2',
        state: 'TURNED_IN',
        late: false,
        courseWorkType: 'SHORT_ANSWER_QUESTION',
        shortAnswerSubmission: {
          answer: 'Use a 220 ohm resistor in series with the LED.'
        }
      }
    ]);
    vi.spyOn(GoogleRepository, 'fetchAnnouncements').mockResolvedValue([]);
    vi.spyOn(GoogleRepository, 'fetchMaterials').mockResolvedValue([]);
    vi.spyOn(GoogleRepository, 'fetchTopics').mockResolvedValue([]);

    const data = await ClassroomService.fetchClassroomData('tok');
    const lab = data.assignments.find((a) => a.id === 'cw-1');
    const quiz = data.assignments.find((a) => a.id === 'cw-2');

    expect(lab.status).toBe('done');
    expect(lab.submissionState).toBe('RETURNED');
    expect(lab.submission).toMatchObject({
      state: 'RETURNED',
      late: true,
      assignedGrade: 95,
      updateTime: '2026-12-01T08:00:00.000Z',
      alternateLink: 'https://classroom.google.com/c/1/a/1/submissions/by-status/me'
    });
    expect(lab.submission.attachments).toHaveLength(3);
    expect(lab.submission.attachments[0]).toEqual({
      name: 'traffic_light_circuit.pdf',
      link: 'https://drive.google.com/file/d/drive-abc1234567/view',
      size: 'Google Drive File',
      driveFileId: 'drive-abc1234567'
    });
    expect(lab.submission.attachments[1]).toEqual({
      name: 'Tinkercad Circuit',
      link: 'https://www.tinkercad.com/things/demo',
      size: 'External Link'
    });
    expect(lab.submission.attachments[2]).toEqual({
      name: 'Demo Video',
      link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      size: 'Video'
    });

    expect(quiz.submissionState).toBe('TURNED_IN');
    expect(quiz.submission.answer).toBe('Use a 220 ohm resistor in series with the LED.');
  });

  it('preserves cached submission data when submissions feed fails and updates it on clean resync', () => {
    const cachedSubmission = {
      state: 'TURNED_IN',
      late: false,
      attachments: [{ name: 'lab2.pdf', link: 'https://drive.google.com/file/d/abc123456789/view', size: 'Google Drive File', driveFileId: 'abc123456789' }]
    };
    saveAssignments([
      {
        id: 'cw-1',
        title: 'Lab 2',
        status: 'done',
        submissionState: 'TURNED_IN',
        submission: cachedSubmission
      }
    ], EMAIL);

    // Partial failure (submissions fetch failed => apiStatus === null, submission omitted)
    const afterFailure = syncClassroomAssignments([
      { id: 'cw-1', title: 'Lab 2', status: null }
    ], EMAIL);
    expect(afterFailure[0].status).toBe('done');
    expect(afterFailure[0].submission).toEqual(cachedSubmission);
    expect(afterFailure[0].submissionState).toBe('TURNED_IN');

    // Successful resync after student unsubmitted and removed files
    const afterUnsubmit = syncClassroomAssignments([
      {
        id: 'cw-1',
        title: 'Lab 2',
        status: 'todo',
        submissionState: 'RECLAIMED_BY_STUDENT',
        submission: { state: 'RECLAIMED_BY_STUDENT', late: false, attachments: [] }
      }
    ], EMAIL);
    expect(afterUnsubmit[0].submissionState).toBe('RECLAIMED_BY_STUDENT');
    expect(afterUnsubmit[0].submission.attachments).toEqual([]);
  });

  it('renders Your Work section with submitted files, grade, late badge, answer, and Ask AI trigger', () => {
    const dispatched = [];
    const listener = (e) => dispatched.push(e.detail);
    window.addEventListener('classroom_hub_open_assistant', listener);

    renderAssignmentDetail({
      id: '72839481234',
      title: 'Ch 2 - Traffic Light',
      course: 'IoT CS',
      courseCode: '1-2',
      courseId: 'c-iot',
      courseColor: 'purple',
      status: 'done',
      points: 100,
      dueDate: '',
      description: 'traffic light',
      attachments: [],
      googleLink: 'https://classroom.google.com/c/1/a/1',
      submissionState: 'RETURNED',
      submission: {
        state: 'RETURNED',
        late: true,
        assignedGrade: 92,
        updateTime: '2026-12-01T07:30:00.000Z',
        alternateLink: 'https://classroom.google.com/c/1/a/1/submissions/me',
        answer: 'Circuit verified on Tinkercad.',
        attachments: [
          {
            name: 'traffic_light_report.pdf',
            link: 'https://drive.google.com/file/d/driveFileId12345/view',
            size: 'Google Drive File',
            driveFileId: 'driveFileId12345'
          }
        ]
      }
    });

    expect(screen.getByTestId('your-work-section')).toBeInTheDocument();
    expect(screen.getByTestId('submission-state-badge')).toHaveTextContent('Returned');
    expect(screen.getByTestId('submission-late-badge')).toHaveTextContent('Done Late');
    expect(screen.getByTestId('submission-grade-badge')).toHaveTextContent('92 / 100');
    expect(screen.getByText('92 / 100 Points')).toBeInTheDocument();
    expect(screen.getByTestId('submission-answer-text')).toHaveTextContent('Circuit verified on Tinkercad.');
    expect(screen.getByText('traffic_light_report.pdf')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('submission-attachment-ask-ai-0'));
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].driveFile.driveFileId).toBe('driveFileId12345');
    expect(dispatched[0].prompt).toMatch(/Review my submitted work/i);

    window.removeEventListener('classroom_hub_open_assistant', listener);
  });

  it('shows empty turned-in message in Thai when turned in with no files', () => {
    renderAssignmentDetail({
      id: '72839481235',
      title: 'Ch 2 - Traffic Light',
      course: 'IoT CS',
      courseCode: '1-2',
      courseId: 'c-iot',
      courseColor: 'purple',
      status: 'done',
      points: 100,
      dueDate: '',
      description: 'traffic light',
      attachments: [],
      googleLink: 'https://classroom.google.com/c/1/a/2',
      submission: {
        state: 'TURNED_IN',
        late: false,
        attachments: []
      }
    }, { lang: 'th' });

    expect(screen.getByText('งานที่ส่ง')).toBeInTheDocument();
    expect(screen.getByTestId('submission-state-badge')).toHaveTextContent('ส่งแล้ว');
    expect(screen.getByTestId('submission-empty-message')).toHaveTextContent('กดส่งงานแล้ว (ไม่มีไฟล์แนบ)');
  });

  it('prompts to sync for legacy cached Classroom assignments without submission data and hides section on custom tasks', () => {
    const syncClassroom = vi.fn();
    const { unmount } = renderAssignmentDetail({
      id: '72839481236',
      title: 'Legacy Cached Assignment',
      course: 'IoT CS',
      courseCode: '1-2',
      courseId: 'c-iot',
      courseColor: 'purple',
      status: 'done',
      points: 100,
      dueDate: '',
      description: 'cached before upgrade',
      attachments: [],
      googleLink: 'https://classroom.google.com/c/1/a/3'
    }, { syncClassroom });

    fireEvent.click(screen.getByTestId('submission-sync-button'));
    expect(syncClassroom).toHaveBeenCalledTimes(1);
    unmount();

    renderAssignmentDetail({
      id: 'assign-custom-99',
      title: 'Personal Study Task',
      course: 'IoT CS',
      courseCode: '1-2',
      courseId: 'c-iot',
      courseColor: 'purple',
      status: 'todo',
      points: null,
      dueDate: '',
      description: 'manual task',
      attachments: []
    });
    expect(screen.queryByTestId('your-work-section')).not.toBeInTheDocument();
  });
});
