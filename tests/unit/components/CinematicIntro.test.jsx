import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import CinematicIntro from '../../../src/components/cinematic/CinematicIntro';
import Settings from '../../../src/pages/Settings';
import { AuthProvider } from '../../../src/contexts/AuthContext';
import { SettingsProvider } from '../../../src/contexts/SettingsContext';
import { ClassroomContext } from '../../../src/contexts/ClassroomContext';
import {
  CINEMATIC_PREF_KEY,
  getCinematicIntroEnabled,
  setCinematicIntroEnabled,
  prefersReducedMotion,
  detectWebGLSupport,
  isMobileViewport,
} from '../../../src/utils/cinematicPrefs';
import {
  primeSnapAudio,
  startChargeHum,
  playSnapSound,
  disposeSnapAudio,
} from '../../../src/utils/snapAudio';
import { setActiveEmail, saveToken, saveProfile } from '../../../src/utils/storage';

describe('Crimson Gold Snap Cinematic Intro', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    disposeSnapAudio();
  });

  it('persists cinematic intro preference and safely detects runtime capabilities', () => {
    expect(getCinematicIntroEnabled()).toBe(true);

    setCinematicIntroEnabled(false);
    expect(localStorage.getItem(CINEMATIC_PREF_KEY)).toBe('false');
    expect(getCinematicIntroEnabled()).toBe(false);

    setCinematicIntroEnabled(true);
    expect(getCinematicIntroEnabled()).toBe(true);

    expect(typeof prefersReducedMotion()).toBe('boolean');
    expect(detectWebGLSupport()).toBe(false);
    expect(typeof isMobileViewport()).toBe('boolean');
  });

  it('handles snapAudio safely with and without Web Audio API', () => {
    expect(primeSnapAudio()).toBe(false);
    const noopHum = startChargeHum();
    expect(() => {
      noopHum.setIntensity(0.75);
      noopHum.stop();
    }).not.toThrow();
    expect(playSnapSound()).toBe(false);

    const createGainNode = () => ({
      gain: {
        value: 0,
        setValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    });
    const createOsc = () => ({
      type: 'sine',
      frequency: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    });
    const createFilter = () => ({
      type: 'lowpass',
      frequency: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      Q: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
    });

    class MockAudioContext {
      constructor() {
        this.state = 'suspended';
        this.currentTime = 0;
        this.sampleRate = 44100;
        this.destination = {};
      }
      resume = vi.fn().mockResolvedValue(undefined);
      createGain = vi.fn(createGainNode);
      createOscillator = vi.fn(createOsc);
      createBiquadFilter = vi.fn(createFilter);
      createBuffer = vi.fn(() => ({
        getChannelData: () => new Float32Array(2048),
      }));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }));
    }

    const origAudioCtx = window.AudioContext;
    window.AudioContext = MockAudioContext;
    try {
      expect(primeSnapAudio()).toBe(true);
      const hum = startChargeHum();
      hum.setIntensity(0.9);
      expect(playSnapSound()).toBe(true);
      hum.stop();
      disposeSnapAudio();
    } finally {
      window.AudioContext = origAudioCtx;
    }
  });

  it('waits for isSyncReady before completing and fades out cleanly once ready', () => {
    vi.useFakeTimers();
    let now = 0;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      return window.setTimeout(() => {
        now += 100;
        cb(now);
      }, 16);
    });
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      window.clearTimeout(id);
    });
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    const onComplete = vi.fn();
    const { rerender } = render(
      <CinematicIntro
        isSyncReady={false}
        lang="th"
        userName="TopZ"
        onComplete={onComplete}
      />
    );

    expect(screen.getByTestId('cinematic-intro-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('cinematic-fallback-stage')).toBeInTheDocument();
    expect(screen.getByText(/TopZ/)).toBeInTheDocument();

    // Advance past 3 seconds while sync is STILL pending -> must NOT complete yet
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onComplete).not.toHaveBeenCalled();

    // Sync completes -> sequence snaps, explodes, fades out, and calls onComplete
    rerender(
      <CinematicIntro
        isSyncReady={true}
        lang="th"
        userName="TopZ"
        onComplete={onComplete}
      />
    );

    act(() => {
      vi.advanceTimersByTime(1500);
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
    rafSpy.mockRestore();
    cafSpy.mockRestore();
  });

  it('supports Skip Animation button and Escape key to finish immediately', () => {
    vi.useFakeTimers();
    let now = 0;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      return window.setTimeout(() => {
        now += 60;
        cb(now);
      }, 16);
    });
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      window.clearTimeout(id);
    });
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    const onComplete = vi.fn();
    const view = render(
      <CinematicIntro
        isSyncReady={false}
        lang="en"
        userName="Student"
        onComplete={onComplete}
      />
    );

    fireEvent.click(screen.getByTestId('skip-cinematic-btn'));
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    view.unmount();

    // Also verify Escape key shortcut
    const onCompleteEsc = vi.fn();
    render(
      <CinematicIntro
        isSyncReady={false}
        lang="en"
        userName="Student"
        onComplete={onCompleteEsc}
      />
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onCompleteEsc).toHaveBeenCalledTimes(1);

    rafSpy.mockRestore();
    cafSpy.mockRestore();
  });

  it('exposes cinematic intro toggle and Preview Snap button in Settings Account tab', () => {
    const email = 's6704062611115@email.kmutnb.ac.th';
    setActiveEmail(email);
    saveToken('tok-cinematic-settings', 3600);
    saveProfile({ name: 'TopZ', email }, email);

    const previewListener = vi.fn();
    window.addEventListener('classroom_hub_preview_snap', previewListener);

    try {
      render(
        <MemoryRouter initialEntries={['/settings']}>
          <AuthProvider>
            <SettingsProvider>
              <ClassroomContext.Provider value={{ assignments: [], schedule: [], resources: [] }}>
                <Settings />
              </ClassroomContext.Provider>
            </SettingsProvider>
          </AuthProvider>
        </MemoryRouter>
      );

      const toggle = screen.getByTestId('toggle-cinematic-intro');
      expect(toggle).toBeChecked();

      fireEvent.click(toggle);
      expect(toggle).not.toBeChecked();
      expect(getCinematicIntroEnabled()).toBe(false);

      fireEvent.click(screen.getByTestId('preview-cinematic-snap-btn'));
      expect(previewListener).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('classroom_hub_preview_snap', previewListener);
    }
  });
});
