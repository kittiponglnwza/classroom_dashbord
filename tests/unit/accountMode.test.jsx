import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { extractEmailDomain, isKmutnbEmail, resolveAccountContext } from '../../src/utils/accountMode';
import { useExams } from '../../src/hooks/useExams';
import { useExamRoom } from '../../src/features/exams/useExamRoom';
import { examRepository } from '../../src/repositories/examRepository';
import { setActiveEmail, saveProfile, saveToken } from '../../src/utils/storage';
import Sidebar from '../../src/components/Sidebar';
import ExamRoom from '../../src/pages/ExamRoom';
import Schedule from '../../src/pages/Schedule';
import Home from '../../src/pages/Home';
import Settings from '../../src/pages/Settings';
import QuickGuideModal from '../../src/components/QuickGuideModal';
import { AuthContext, AuthProvider } from '../../src/contexts/AuthContext';
import { SettingsContext, SettingsProvider } from '../../src/contexts/SettingsContext';
import { ClassroomContext, ClassroomProvider } from '../../src/contexts/ClassroomContext';
import { ClassroomUIContext } from '../../src/contexts/ClassroomUIContext';
import { ToastContext, ToastProvider } from '../../src/contexts/ToastContext';

function createAuthValue(profile, overrides = {}) {
  return {
    isLoggedIn: true,
    isCachedSession: false,
    isAuthReady: true,
    isLoggingIn: false,
    accessToken: 'mock-token',
    rememberedAccount: { email: profile.email, name: profile.name },
    rememberMe: true,
    authError: '',
    profile,
    login: vi.fn(),
    logout: vi.fn(),
    initClient: vi.fn(() => () => {}),
    handleProfileSave: vi.fn(),
    handleRememberMeChange: vi.fn(),
    ...overrides,
  };
}

function createSettingsValue(lang = 'en', overrides = {}) {
  return {
    lang,
    toggleLang: vi.fn(),
    alertSettings: {},
    discordTelemetry: null,
    historyLogs: [],
    handleToggleSetting: vi.fn(),
    handleUpdateSetting: vi.fn(),
    handleTimeChange: vi.fn(),
    refreshNotificationData: vi.fn(),
    ...overrides,
  };
}

function createClassroomValue(overrides = {}) {
  return {
    assignments: [],
    courses: [],
    resources: [],
    topics: [],
    schedule: [],
    academicData: { semesters: [], enrolledCourses: [] },
    isSyncing: false,
    lastSyncTime: null,
    syncClassroom: vi.fn(),
    handleStatusChange: vi.fn(),
    handleSaveScheduleEntry: vi.fn(),
    handleDeleteScheduleEntry: vi.fn(),
    handleClearSchedule: vi.fn(),
    handleImportRegData: vi.fn(),
    extensionStatus: { connected: true },
    requestExtensionSync: vi.fn(),
    ...overrides,
  };
}

function createUiValue(overrides = {}) {
  return {
    visibleCourses: [],
    visibleAssignments: [],
    visibleResources: [],
    hiddenCourseIds: [],
    ...overrides,
  };
}

function renderWithMockProviders(ui, {
  profile = { name: 'Test User', email: 'student@kmutnb.ac.th', studentId: '' },
  lang = 'en',
  initialEntries = ['/'],
  authOverrides = {},
  classroomOverrides = {},
  uiOverrides = {},
} = {}) {
  if (profile?.email) {
    setActiveEmail(profile.email);
    saveProfile(profile, profile.email);
  }
  const authValue = createAuthValue(profile, authOverrides);
  const settingsValue = createSettingsValue(lang);
  const classroomValue = createClassroomValue(classroomOverrides);
  const uiValue = createUiValue(uiOverrides);
  const toastValue = { addToast: vi.fn() };

  return {
    authValue,
    classroomValue,
    ...render(
      <MemoryRouter initialEntries={initialEntries}>
        <AuthContext.Provider value={authValue}>
          <SettingsContext.Provider value={settingsValue}>
            <ToastContext.Provider value={toastValue}>
              <ClassroomContext.Provider value={classroomValue}>
                <ClassroomUIContext.Provider value={uiValue}>
                  {ui}
                </ClassroomUIContext.Provider>
              </ClassroomContext.Provider>
            </ToastContext.Provider>
          </SettingsContext.Provider>
        </AuthContext.Provider>
      </MemoryRouter>
    ),
  };
}

describe('Adaptive Account Mode (TC-01 to TC-18)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  // ── Domain Detection & Anti-Spoofing (TC-01 to TC-05) ───────────────────

  it('TC-01: detects KMUTNB root and subdomain emails accurately (case-insensitive)', () => {
    expect(extractEmailDomain('  S6704062611115@Email.KMUTNB.AC.TH  ')).toBe('email.kmutnb.ac.th');
    expect(isKmutnbEmail('student@kmutnb.ac.th')).toBe(true);
    expect(isKmutnbEmail('s6704062611115@email.kmutnb.ac.th')).toBe(true);

    const ctx = resolveAccountContext('s6704062611115@email.kmutnb.ac.th');
    expect(ctx.accountType).toBe('kmutnb');
    expect(ctx.isKmutnb).toBe(true);
    expect(ctx.issuerCode).toBe('KMUTNB');
    expect(ctx.workspaceLabel.en).toBe('KMUTNB Workspace');
    expect(ctx.features).toEqual({
      scibaseExamLookup: true,
      academicGpa: true,
      regImport: true,
      regExtension: true,
      kmutnbIdDecoder: true,
    });
  });

  it('TC-02: rejects spoofed domains containing kmutnb substring', () => {
    const spoofed = [
      'student@fake-kmutnb.ac.th',
      'student@kmutnb.ac.th.evil.com',
      'kmutnb@gmail.com',
      's6704062611115@notkmutnb.ac.th',
    ];

    for (const email of spoofed) {
      expect(isKmutnbEmail(email)).toBe(false);
      const ctx = resolveAccountContext(email);
      expect(ctx.isKmutnb).toBe(false);
      expect(ctx.features.scibaseExamLookup).toBe(false);
      expect(ctx.features.academicGpa).toBe(false);
      expect(ctx.features.regImport).toBe(false);
      expect(ctx.features.regExtension).toBe(false);
      expect(ctx.features.kmutnbIdDecoder).toBe(false);
    }
  });

  it('TC-03: maps known Thai universities to university mode with dynamic labels and zero KMUTNB features', () => {
    const cases = [
      { email: '67010001@kmitl.ac.th', issuerCode: 'KMITL', workspaceEn: 'KMITL Workspace' },
      { email: 'student@chula.ac.th', issuerCode: 'CHULA', workspaceEn: 'CHULA Workspace' },
      { email: 'nisit@ku.th', issuerCode: 'KU', workspaceEn: 'KU Workspace' },
      { email: 'dev@mail.kmutt.ac.th', issuerCode: 'KMUTT', workspaceEn: 'KMUTT Workspace' },
      { email: 'med@student.mahidol.edu', issuerCode: 'MAHIDOL', workspaceEn: 'MAHIDOL Workspace' },
      { email: 'sci@cmu.ac.th', issuerCode: 'CMU', workspaceEn: 'CMU Workspace' },
    ];

    for (const c of cases) {
      const ctx = resolveAccountContext(c.email);
      expect(ctx.accountType).toBe('university');
      expect(ctx.isKmutnb).toBe(false);
      expect(ctx.issuerCode).toBe(c.issuerCode);
      expect(ctx.workspaceLabel.en).toBe(c.workspaceEn);
      expect(ctx.features.scibaseExamLookup).toBe(false);
      expect(ctx.features.academicGpa).toBe(false);
    }
  });

  it('TC-04: classifies unknown .ac.* and .edu domains as generic university mode', () => {
    const ox = resolveAccountContext('alice@ox.ac.uk');
    expect(ox.accountType).toBe('university');
    expect(ox.isKmutnb).toBe(false);
    expect(ox.issuerCode).toBe('OX');
    expect(ox.workspaceLabel.en).toBe('OX Workspace');

    const mit = resolveAccountContext('bob@mit.edu');
    expect(mit.accountType).toBe('university');
    expect(mit.issuerCode).toBe('MIT');
    expect(mit.features.scibaseExamLookup).toBe(false);
  });

  it('TC-05: classifies personal Gmail and empty email as personal mode', () => {
    const gmail = resolveAccountContext('somchai@gmail.com');
    expect(gmail.accountType).toBe('personal');
    expect(gmail.isKmutnb).toBe(false);
    expect(gmail.workspaceLabel.en).toBe('Student Workspace');
    expect(gmail.issuerCode).toBe('CLASSROOM HUB');
    expect(gmail.features.scibaseExamLookup).toBe(false);
    expect(gmail.features.academicGpa).toBe(false);

    const custom = resolveAccountContext('somchai@gmail.com', { institution: 'Triam Udom' });
    expect(custom.institutionName.en).toBe('Triam Udom');

    const empty = resolveAccountContext('');
    expect(empty.accountType).toBe('personal');
    expect(empty.isKmutnb).toBe(false);
  });

  // ── SciBase & Extension Bridge Isolation (TC-06 to TC-08) ───────────────

  it('TC-06: useExams never calls SciBase for non-KMUTNB accounts even with 13-digit studentId, while serving manual exams', async () => {
    const fetchSpy = vi.spyOn(examRepository, 'fetchExams');
    examRepository.saveToCache(
      'user@gmail.com',
      [],
      [{ id: 'm1', courseCode: 'CS101', courseName: 'Intro to CS', date: '2026-12-20', time: '09:00-12:00', room: 'A101', isManual: true }],
      null
    );

    const { result } = renderHook(() => useExams('user@gmail.com', 'en', '6704062611115'));

    await waitFor(() => {
      expect(result.current.hasCheckedExams).toBe(true);
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.current.seatingLookupEnabled).toBe(false);
    expect(result.current.allExams).toHaveLength(1);
    expect(result.current.allExams[0].courseCode).toBe('CS101');
  });

  it('TC-07: useExamRoom blocks SciBase search for external university accounts while preserving manual exam save', async () => {
    const fetchSpy = vi.spyOn(examRepository, 'fetchExams');
    const { result } = renderHook(() => useExamRoom('67010001@kmitl.ac.th', 'en', '6704062611115'));

    await act(async () => {
      await result.current.handleSearch();
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.current.unlistedInfo).toBeNull();

    act(() => {
      result.current.handleSaveManualExam({
        courseCode: 'KMITL101',
        courseName: 'Calculus I',
        date: '2026-12-22',
        time: '13:00-16:00',
        room: 'ECC-201',
        examType: 'final',
      });
    });

    expect(result.current.sortedExams.some((e) => e.courseCode === 'KMITL101')).toBe(true);
  });

  it('TC-08: ClassroomProvider ignores CH_EXTENSION_BRIDGE snapshots for non-KMUTNB accounts', async () => {
    const fetchSpy = vi.spyOn(examRepository, 'fetchExams');
    setActiveEmail('student@gmail.com');
    saveProfile({ name: 'Gmail User', email: 'student@gmail.com', studentId: '6704062611115' }, 'student@gmail.com');

    render(
      <MemoryRouter>
        <AuthProvider>
          <SettingsProvider>
            <ToastProvider>
              <ClassroomProvider>
                <div data-testid="bridge-probe">ready</div>
              </ClassroomProvider>
            </ToastProvider>
          </SettingsProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        source: window,
        data: {
          source: 'CH_EXTENSION_BRIDGE',
          type: 'REG_SNAPSHOT_DATA',
          payload: { scheduleRawText: '040613101 Test Course' },
        },
      }));
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('bridge-probe')).toBeInTheDocument();
  });

  // ── Navigation & Route Guard (TC-09 to TC-11) ───────────────────────────

  it('TC-09: Sidebar displays KMUTNB Workspace, Academic link, and Exam Seating for KMUTNB accounts', () => {
    renderWithMockProviders(<Sidebar />, {
      profile: { name: 'Kmutnb Student', email: 's6704062611115@email.kmutnb.ac.th', studentId: '6704062611115' },
      lang: 'en',
    });

    expect(screen.getByText('KMUTNB Workspace')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Academic/i })).toHaveAttribute('href', '/academic');
    expect(screen.getByRole('link', { name: /Exam Seating/i })).toHaveAttribute('href', '/exam-room');
  });

  it('TC-10: Sidebar hides Academic and adapts labels for external university and personal accounts', () => {
    const { unmount } = renderWithMockProviders(<Sidebar />, {
      profile: { name: 'KMITL Student', email: '67010001@kmitl.ac.th', studentId: '67010001' },
      lang: 'en',
    });

    expect(screen.getByText('KMITL Workspace')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Academic/i })).toBeNull();
    expect(screen.getByRole('link', { name: /Exam Schedule/i })).toHaveAttribute('href', '/exam-room');
    unmount();

    renderWithMockProviders(<Sidebar />, {
      profile: { name: 'Gmail User', email: 'somchai@gmail.com', studentId: '' },
      lang: 'en',
    });
    expect(screen.getByText('Student Workspace')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Academic/i })).toBeNull();
    expect(screen.getByRole('link', { name: /Exam Schedule/i })).toHaveAttribute('href', '/exam-room');
  });

  it('TC-11: App guards /academic for non-KMUTNB accounts with a clean fallback and Home link', async () => {
    // Dynamically import App after setting up localStorage session
    const { default: App } = await import('../../src/App');
    window.history.pushState({}, '', '/academic');
    localStorage.setItem('classroom_hub_language', 'en');
    setActiveEmail('student@kmitl.ac.th');
    saveProfile({ name: 'KMITL Student', email: 'student@kmitl.ac.th' }, 'student@kmitl.ac.th');
    localStorage.setItem('classroom_hub_remembered_account', JSON.stringify({
      email: 'student@kmitl.ac.th',
      name: 'KMITL Student',
    }));
    // Provide a valid cached token so AuthProvider boots logged in
    saveToken('mock-valid-token', 3600);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Academic & GPA is for KMUTNB Accounts/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /Back to Home/i })).toHaveAttribute('href', '/');
    window.history.pushState({}, '', '/');
  });

  // ── Page Adaptations (TC-12 to TC-14) ───────────────────────────────────

  it('TC-12: ExamRoom shows clean manual Exam Schedule mode for non-KMUTNB accounts (no SciBase / no Reg Import)', () => {
    renderWithMockProviders(<ExamRoom />, {
      profile: { name: 'KMITL Student', email: '67010001@kmitl.ac.th', studentId: '67010001' },
      lang: 'en',
    });

    expect(screen.getByRole('heading', { name: 'Exam Schedule' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add.*Exam/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Import.*Reg/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Check Seating/i })).toBeNull();
    expect(screen.queryByText(/SciBase/i)).toBeNull();
  });

  it('TC-13: Schedule hides Import KMUTNB Reg button for non-KMUTNB accounts while keeping Add Class', () => {
    renderWithMockProviders(<Schedule />, {
      profile: { name: 'Gmail User', email: 'somchai@gmail.com', studentId: '' },
      lang: 'en',
    });

    expect(screen.queryByRole('button', { name: /Import.*Reg/i })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Add Class/i }).length).toBeGreaterThan(0);
  });

  it('TC-14: Home shows the countdown shortcut without the duplicate Next Exam panel', () => {
    renderWithMockProviders(<Home />, {
      profile: { name: 'Chula Student', email: 'student@chula.ac.th', studentId: '' },
      lang: 'en',
      classroomOverrides: { schedule: [] },
    });

    expect(screen.getByRole('link', { name: 'Go to Schedule' })).toHaveAttribute('href', '/schedule');
    expect(screen.queryByText(/KMUTNB Reg/i)).toBeNull();
    expect(screen.getByRole('link', { name: 'No upcoming exam' })).toHaveAttribute('href', '/exam-room');
    expect(screen.queryByText(/Add exams manually/i)).toBeNull();
  });

  // ── Settings, Hunter Card & QuickGuide (TC-15 to TC-17) ─────────────────

  it('TC-15: Settings + Hunter Card for external university accepts non-13-digit ID and shows university issuer', () => {
    const { authValue } = renderWithMockProviders(<Settings />, {
      profile: { name: 'Nattapong', email: '67010001@kmitl.ac.th', studentId: '67010001' },
      lang: 'en',
    });

    expect(screen.getByText("Official Student's License")).toBeInTheDocument();
    expect(screen.getByText('KMITL')).toBeInTheDocument();
    expect(screen.queryByTestId('kmutnb-profile-breakdown')).toBeNull();

    const idInput = screen.getByLabelText(/Student ID/i);
    fireEvent.change(idInput, { target: { value: '67010999' } });
    fireEvent.change(screen.getByLabelText(/Major \/ Faculty/i), { target: { value: 'Software Engineering' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Preferences/i }));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(authValue.handleProfileSave).toHaveBeenCalledWith(expect.objectContaining({
      studentId: '67010999',
      major: 'Software Engineering',
    }));
  });

  it('TC-16: Settings + Hunter Card for personal Gmail shows Official Member License and clean card back', () => {
    renderWithMockProviders(<Settings />, {
      profile: { name: 'Somchai', email: 'somchai@gmail.com', studentId: '', institution: 'My Academy', major: 'Math' },
      lang: 'en',
    });

    expect(screen.getByText('Official Member License')).toBeInTheDocument();
    expect(screen.getByText('CLASSROOM HUB')).toBeInTheDocument();
    expect(screen.getByText('My Academy')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('flip-student-card-btn'));
    expect(screen.getByText('GOOGLE OAUTH')).toBeInTheDocument();
    expect(screen.queryByText('ICIT SSO')).toBeNull();
    expect(screen.queryByText(/REG · SCIBASE/i)).toBeNull();
  });

  it('TC-17: QuickGuideModal hides KMUTNB Reg and Extension zip for non-KMUTNB accounts', () => {
    renderWithMockProviders(<QuickGuideModal isOpen={true} onClose={vi.fn()} lang="en" />, {
      profile: { name: 'Gmail User', email: 'somchai@gmail.com' },
      lang: 'en',
    });

    const scheduleTab = screen.getByRole('button', { name: 'Schedule & Exams' });
    expect(scheduleTab).toBeInTheDocument();
    fireEvent.click(scheduleTab);

    expect(screen.getByText(/1\. Build Your Weekly Timetable/i)).toBeInTheDocument();
    expect(screen.queryByText(/reg\.kmutnb\.ac\.th/i)).toBeNull();
    expect(screen.queryByRole('link', { name: /Download Extension/i })).toBeNull();
  });

  // ── Account-Switch Reactivity (TC-18) ───────────────────────────────────

  it('TC-18: Sidebar reactively switches between KMUTNB and Gmail modes without stale links', () => {
    const { rerender } = render(
      <MemoryRouter>
        <AuthContext.Provider value={createAuthValue({ name: 'User A', email: 's6704062611115@email.kmutnb.ac.th' })}>
          <SettingsContext.Provider value={createSettingsValue('en')}>
            <ClassroomUIContext.Provider value={createUiValue()}>
              <Sidebar />
            </ClassroomUIContext.Provider>
          </SettingsContext.Provider>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByText('KMUTNB Workspace')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Academic/i })).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <AuthContext.Provider value={createAuthValue({ name: 'User B', email: 'userb@gmail.com' })}>
          <SettingsContext.Provider value={createSettingsValue('en')}>
            <ClassroomUIContext.Provider value={createUiValue()}>
              <Sidebar />
            </ClassroomUIContext.Provider>
          </SettingsContext.Provider>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByText('Student Workspace')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Academic/i })).toBeNull();

    rerender(
      <MemoryRouter>
        <AuthContext.Provider value={createAuthValue({ name: 'User A', email: 's6704062611115@email.kmutnb.ac.th' })}>
          <SettingsContext.Provider value={createSettingsValue('en')}>
            <ClassroomUIContext.Provider value={createUiValue()}>
              <Sidebar />
            </ClassroomUIContext.Provider>
          </SettingsContext.Provider>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByText('KMUTNB Workspace')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Academic/i })).toBeInTheDocument();
  });
});
