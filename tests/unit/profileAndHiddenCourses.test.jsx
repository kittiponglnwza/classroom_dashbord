import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { syncManager } from '../../src/services/SyncManager';
import { AuthProvider, useAuth } from '../../src/contexts/AuthContext';
import { ClassroomContext } from '../../src/contexts/ClassroomContext';
import { ClassroomUIProvider, useClassroomUI } from '../../src/contexts/ClassroomUIContext';
import { SettingsContext } from '../../src/contexts/SettingsContext';
import { ToastContext } from '../../src/contexts/ToastContext';
import { STORAGE_CONFIG } from '../../src/config/storage';
import { setActiveEmail, saveProfile, saveHiddenCourses, saveToken } from '../../src/utils/storage';

const KEYS = STORAGE_CONFIG.keys;

function AuthProbe() {
  const { profile, logout } = useAuth();
  return (
    <div>
      <span data-testid="probe-name">{profile?.name || ''}</span>
      <span data-testid="probe-id">{profile?.studentId || ''}</span>
      <button type="button" onClick={logout}>Logout</button>
    </div>
  );
}

function ClassroomUIProbe() {
  const { visibleCourses, visibleAssignments, visibleResources } = useClassroomUI();
  return (
    <div>
      <span data-testid="visible-courses">{visibleCourses.map(c => c.id).join(',')}</span>
      <span data-testid="visible-assignments">{visibleAssignments.map(a => a.id).join(',')}</span>
      <span data-testid="visible-resources">{visibleResources.map(r => r.id).join(',')}</span>
    </div>
  );
}

describe('Profile Persistence Across Logout/Re-Login & Hidden/Archived Course Filtering', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    syncManager.cancel();
    vi.restoreAllMocks();
  });

  // ── Profile Merge & Re-Login Persistence ────────────────────────────────

  it('preserves customized Drive profile over newer un-customized Google OAuth default on re-login', () => {
    const email = 'student@email.kmutnb.ac.th';
    const profileKey = `${KEYS.profile}_${email}`;

    const localPayload = {
      [profileKey]: JSON.stringify({
        version: 2,
        timestamp: '2026-11-30T01:25:00.000Z', // Newer (fresh login default from Google OAuth)
        data: {
          name: 'KITTIPONG TEERASEE',
          email,
          avatarUrl: 'https://lh3.googleusercontent.com/fresh-avatar',
          studentId: '6704062611115',
        },
      }),
    };

    const remotePayload = {
      [profileKey]: JSON.stringify({
        version: 2,
        timestamp: '2026-11-30T01:00:00.000Z', // Older (saved before logout)
        data: {
          name: 'Kittipong Custom',
          email,
          avatarUrl: 'https://lh3.googleusercontent.com/old-avatar',
          studentId: '6704062611115',
          isCustomized: true,
        },
      }),
    };

    const merged = syncManager.mergePayloads(localPayload, remotePayload, email);
    const parsed = JSON.parse(merged[profileKey]);

    expect(parsed.data.name).toBe('Kittipong Custom');
    expect(parsed.data.isCustomized).toBe(true);
    expect(parsed.data.avatarUrl).toBe('https://lh3.googleusercontent.com/fresh-avatar');
    expect(parsed.data.email).toBe(email);
  });

  it('preserves customized local profile over un-customized remote profile', () => {
    const email = 'student@gmail.com';
    const profileKey = `${KEYS.profile}_${email}`;

    const localPayload = {
      [profileKey]: JSON.stringify({
        version: 2,
        timestamp: '2026-11-30T01:00:00.000Z',
        data: {
          name: 'Local Custom Name',
          email,
          institution: 'KMITL',
          major: 'CE',
          isCustomized: true,
        },
      }),
    };

    const remotePayload = {
      [profileKey]: JSON.stringify({
        version: 2,
        timestamp: '2026-11-30T01:30:00.000Z',
        data: {
          name: 'Google Default Name',
          email,
          avatarUrl: 'https://lh3.googleusercontent.com/remote-avatar',
        },
      }),
    };

    const merged = syncManager.mergePayloads(localPayload, remotePayload, email);
    const parsed = JSON.parse(merged[profileKey]);

    expect(parsed.data.name).toBe('Local Custom Name');
    expect(parsed.data.institution).toBe('KMITL');
    expect(parsed.data.major).toBe('CE');
    expect(parsed.data.isCustomized).toBe(true);
  });

  it('resolves concurrent edits when BOTH local and remote profiles are customized using latest timestamp', () => {
    const email = 'student@email.kmutnb.ac.th';
    const profileKey = `${KEYS.profile}_${email}`;

    const localPayload = {
      [profileKey]: JSON.stringify({
        version: 2,
        timestamp: '2026-11-30T01:10:00.000Z',
        data: { name: 'Older Custom Name', email, isCustomized: true },
      }),
    };

    const remotePayload = {
      [profileKey]: JSON.stringify({
        version: 2,
        timestamp: '2026-11-30T01:20:00.000Z',
        data: { name: 'Newer Custom Name', email, isCustomized: true },
      }),
    };

    const merged = syncManager.mergePayloads(localPayload, remotePayload, email);
    const parsed = JSON.parse(merged[profileKey]);

    expect(parsed.data.name).toBe('Newer Custom Name');
    expect(parsed.data.isCustomized).toBe(true);
  });

  it('AuthProvider reloads restored custom profile immediately on classroom_hub_remote_applied and flushes sync on logout', async () => {
    const email = 'student@email.kmutnb.ac.th';
    setActiveEmail(email);
    saveToken('mock-token', 3600);
    saveProfile({ name: 'GOOGLE DEFAULT', email, studentId: '6704062611115' }, email);

    const flushSpy = vi.spyOn(syncManager, 'flush').mockReturnValue(null);

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthProbe />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByTestId('probe-name')).toHaveTextContent('GOOGLE DEFAULT');

    // Simulate Drive sync writing the restored custom profile and broadcasting remote_applied
    act(() => {
      saveProfile({ name: 'My Restored Name', email, studentId: '6704062611115', isCustomized: true }, email);
      window.dispatchEvent(new CustomEvent('classroom_hub_remote_applied', { detail: { email } }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('probe-name')).toHaveTextContent('My Restored Name');
    });

    // Clicking logout flushes any pending debounced sync before wiping local state
    act(() => {
      screen.getByRole('button', { name: 'Logout' }).click();
    });
    expect(flushSpy).toHaveBeenCalledWith({ keepalive: true });
  });

  // ── Hidden & Archived Course Filtering ──────────────────────────────────

  it('filters out hidden courses (by ID or name) and archived courses while keeping active courses and manual tasks', () => {
    const email = 'student@email.kmutnb.ac.th';
    setActiveEmail(email);
    saveToken('mock-token', 3600);
    saveProfile({ name: 'Student', email }, email);
    // Hide course c-hidden (stored as string, tested against numeric & string courseId)
    saveHiddenCourses(['c-hidden'], email);

    const mockClassroom = {
      courses: [
        { id: 'c-active', name: '040613708 Generative AI' },
        { id: 'c-hidden', name: '169Inter-networking Technology' },
      ],
      assignments: [
        { id: 'a-active', title: 'Active HW', courseId: 'c-active', course: '040613708 Generative AI' },
        { id: 'a-hidden-id', title: 'Hidden By ID', courseId: 'c-hidden', course: '169Inter-networking Technology' },
        { id: 'a-hidden-name', title: 'Hidden By Name Only', course: '  169inter-networking technology ' },
        { id: 'a-archived-id', title: 'Old Term Archived', courseId: 'c-archived-999', course: 'Old Semester Course' },
        { id: 'a-archived-legacy', title: 'Old Legacy Classroom HW', course: 'Deleted Course Name' },
        { id: 'assign-manual-1', title: 'My Custom Task', course: 'Personal Study' },
      ],
      resources: [
        { id: 'r-active', title: 'Active Slide', courseId: 'c-active', course: '040613708 Generative AI' },
        { id: 'r-hidden', title: 'Hidden Slide', courseId: 'c-hidden', course: '169Inter-networking Technology' },
        { id: 'r-archived', title: 'Archived Slide', courseId: 'c-archived-999', course: 'Old Semester Course' },
      ],
      syncCourses: vi.fn(),
    };

    render(
      <MemoryRouter>
        <AuthProvider>
          <SettingsContext.Provider value={{ lang: 'en' }}>
            <ToastContext.Provider value={{ addToast: vi.fn() }}>
              <ClassroomContext.Provider value={mockClassroom}>
                <ClassroomUIProvider>
                  <ClassroomUIProbe />
                </ClassroomUIProvider>
              </ClassroomContext.Provider>
            </ToastContext.Provider>
          </SettingsContext.Provider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByTestId('visible-courses')).toHaveTextContent('c-active');
    expect(screen.getByTestId('visible-assignments')).toHaveTextContent('a-active,assign-manual-1');
    expect(screen.getByTestId('visible-resources')).toHaveTextContent('r-active');
  });
});
