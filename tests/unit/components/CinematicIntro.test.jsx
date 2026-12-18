import fs from 'node:fs';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import CinematicIntro from '../../../src/components/cinematic/CinematicIntro';
import {
  applyHeroPose,
  buildCrimsonHeroFromGLTF,
  GAUNTLET_POSES,
} from '../../../src/components/cinematic/gauntletBuilder';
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
  resetWebGLSupportCache,
  isMobileViewport,
} from '../../../src/utils/cinematicPrefs';
import {
  primeSnapAudio,
  startChargeHum,
  playSlowMoDrop,
  playSnapSound,
  disposeSnapAudio,
} from '../../../src/utils/snapAudio';
import { setActiveEmail, saveToken, saveProfile } from '../../../src/utils/storage';

vi.mock('../../../src/components/cinematic/GauntletScene', () => ({
  default: () => <div data-testid="mock-webgl-gauntlet-canvas" />,
}));

describe('Stylized 3D Crimson-Gold Gauntlet Slow-Motion Snap Intro', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetWebGLSupportCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetWebGLSupportCache();
    disposeSnapAudio();
  });

  it('builds the sculpted 3D crimson-gold hero rig with 6 cosmic gems, exact pinch contact, wide head separation, and clean disposal', async () => {
    const buf = fs.readFileSync('public/models/crimson-hero.glb');
    const ab = new ArrayBuffer(buf.byteLength);
    new Uint8Array(ab).set(buf);
    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => loader.parse(ab, '', resolve, reject));

    const rig = buildCrimsonHeroFromGLTF(gltf.scene);
    expect(rig.root.name).toBe('GauntletRoot');
    expect(rig.gemMaterials).toHaveLength(6);
    expect(rig.nodes.spine2).toBeTruthy();
    expect(rig.nodes.head).toBeTruthy();
    expect(rig.nodes.rightShoulder).toBeTruthy();
    expect(rig.nodes.rightForeArm).toBeTruthy();
    expect(rig.nodes.rightHand).toBeTruthy();
    expect(rig.nodes.thumb1).toBeTruthy();
    expect(rig.nodes.middle1).toBeTruthy();
    expect(rig.nodes.snapContact).toBeTruthy();

    // Verify thumb and middle fingertips press pad-to-pad (< 0.035m) in `charge` without blocking Head
    const thumbTip = rig.root.getObjectByName('Thumb_Tip');
    const middleTip = rig.root.getObjectByName('Middle_Tip');
    expect(thumbTip).toBeTruthy();
    expect(middleTip).toBeTruthy();

    applyHeroPose(rig.nodes, GAUNTLET_POSES.charge, GAUNTLET_POSES.charge, 1);
    rig.root.updateMatrixWorld(true);
    const tPos = new THREE.Vector3();
    const mPos = new THREE.Vector3();
    const headPos = new THREE.Vector3();
    const handPos = new THREE.Vector3();
    thumbTip.getWorldPosition(tPos);
    middleTip.getWorldPosition(mPos);
    rig.nodes.head.getWorldPosition(headPos);
    rig.nodes.rightHand.getWorldPosition(handPos);

    expect(tPos.distanceTo(mPos)).toBeLessThan(0.035);
    expect(headPos.x - handPos.x).toBeGreaterThan(0.3);

    // Verify snap whips middle finger sharply away from thumb
    applyHeroPose(rig.nodes, GAUNTLET_POSES.snap, GAUNTLET_POSES.snap, 1);
    rig.root.updateMatrixWorld(true);
    thumbTip.getWorldPosition(tPos);
    middleTip.getWorldPosition(mPos);
    expect(tPos.distanceTo(mPos)).toBeGreaterThan(0.065);
    expect(GAUNTLET_POSES.snap.middle1[2]).toBeGreaterThan(GAUNTLET_POSES.charge.middle1[2]);

    expect(() => rig.dispose()).not.toThrow();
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

  it('handles charge hum, 6-stone chimes, slow-mo drop, and snap sound safely', () => {
    expect(primeSnapAudio()).toBe(false);
    const noopHum = startChargeHum();
    expect(() => {
      noopHum.setIntensity(0.75);
      noopHum.triggerGemChime(2);
      noopHum.stop();
    }).not.toThrow();
    expect(playSlowMoDrop()).toBe(false);
    expect(playSnapSound()).toBe(false);

    const createGainNode = () => ({
      gain: {
        value: 0,
        setValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    });
    const createOsc = () => ({
      type: 'sine',
      frequency: {
        setValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    });
    const createFilter = () => ({
      type: 'lowpass',
      frequency: {
        setValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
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
      createBuffer = vi.fn((_ch, len) => ({
        getChannelData: () => new Float32Array(len || 2048),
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
      hum.triggerGemChime(0);
      hum.triggerGemChime(5);
      hum.stop();
      expect(playSlowMoDrop()).toBe(true);
      expect(playSnapSound()).toBe(true);
      disposeSnapAudio();
    } finally {
      window.AudioContext = origAudioCtx;
    }
  });

  it('waits for isSyncReady before entering slow-mo snap and completes cleanly once ready', () => {
    vi.useFakeTimers();
    let now = 0;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      return window.setTimeout(() => {
        now += 50;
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

    // Advance past 3.5s simulated time while sync is STILL pending -> holds in CHARGING
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(onComplete).not.toHaveBeenCalled();

    // Sync completes -> enters SLOW_MO -> SNAP -> EXPLOSION -> REVEAL_DASHBOARD -> calls onComplete
    rerender(
      <CinematicIntro
        isSyncReady={true}
        lang="th"
        userName="TopZ"
        onComplete={onComplete}
      />
    );

    act(() => {
      vi.advanceTimersByTime(2200);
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
        now += 50;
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
      vi.advanceTimersByTime(260);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    view.unmount();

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
      vi.advanceTimersByTime(260);
    });
    expect(onCompleteEsc).toHaveBeenCalledTimes(1);

    rafSpy.mockRestore();
    cafSpy.mockRestore();
  });

  it('still renders the 3D Gauntlet stage on Windows PCs where prefers-reduced-motion is true', () => {
    const origMatchMedia = window.matchMedia;
    const origUserAgent = navigator.userAgent;
    const origGetContext = HTMLCanvasElement.prototype.getContext;

    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    Object.defineProperty(window.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/134.0.0.0',
      configurable: true,
    });
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({});
    resetWebGLSupportCache();

    try {
      const view = render(
        <CinematicIntro
          isSyncReady={false}
          mode="login"
          lang="th"
          userName="TopZ"
          onComplete={vi.fn()}
        />
      );

      expect(screen.getByTestId('gauntlet-3d-stage')).toBeInTheDocument();
      expect(screen.getByTestId('mock-webgl-gauntlet-canvas')).toBeInTheDocument();
      expect(screen.queryByTestId('cinematic-fallback-stage')).not.toBeInTheDocument();
      view.unmount();
    } finally {
      window.matchMedia = origMatchMedia;
      Object.defineProperty(window.navigator, 'userAgent', {
        value: origUserAgent,
        configurable: true,
      });
      HTMLCanvasElement.prototype.getContext = origGetContext;
      resetWebGLSupportCache();
    }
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
