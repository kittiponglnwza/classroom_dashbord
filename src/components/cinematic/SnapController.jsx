import { useEffect, useRef, useState, useCallback } from 'react';
import gsap from 'gsap';
import {
  startChargeHum,
  playSlowMoDrop,
  playSnapSound,
  disposeSnapAudio,
} from '../../utils/snapAudio';

export const SCENE_PHASES = {
  LOADING: 'loading',
  REVEAL: 'reveal',
  CHARGING: 'charging',
  SLOW_MO: 'slow_mo',
  SNAP: 'snap',
  EXPLOSION: 'explosion',
  REVEAL_DASHBOARD: 'reveal_dashboard',
  DONE: 'done',
};

const T_LOADING_END = 0.35;
const T_REVEAL_END = 1.15;
const T_MIN_CHARGE_END = 2.6;
const SAFETY_SYNC_TIMEOUT_SEC = 12.0;

const SLOW_MO_DURATION = 0.56;
const SNAP_DURATION = 0.38;
const EXPLOSION_DURATION = 1.0;
const REVEAL_DASHBOARD_DURATION = 0.8;
const SKIP_FADE_DURATION = 0.24;

const easeOutCubic = gsap.parseEase('power3.out');
const easeInOutCubic = gsap.parseEase('power2.inOut');
const easeSlowMoZoom = gsap.parseEase('power2.in');
const easeSnapImpact = gsap.parseEase('expo.out');

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/**
 * Orchestrates the widescreen character Cosmic Gauntlet sequence with:
 * - Sync-gated 6-stone energy charging
 * - Dramatic 0.10x bullet-time slow-motion beat right before the snap
 * - Heavy snap impact + shockwave halo + 6-color cosmic lightning explosion
 */
export function useSnapTimeline({ isSyncReady, reducedMotion = false, onComplete }) {
  const [phase, setPhase] = useState(SCENE_PHASES.LOADING);
  const [isWaitingForSync, setIsWaitingForSync] = useState(false);

  const isSyncReadyRef = useRef(Boolean(isSyncReady));
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    isSyncReadyRef.current = Boolean(isSyncReady);
  }, [isSyncReady]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const timelineRef = useRef({
    phase: SCENE_PHASES.LOADING,
    elapsed: 0,
    simTime: 0,
    timeScale: 1,
    loadingProgress: 0,
    revealProgress: 0,
    chargeProgress: 0,
    activeGemCount: 0,
    slowMoProgress: 0,
    snapProgress: 0,
    explosionProgress: 0,
    revealDashboardProgress: 0,
    flashOpacity: 0,
    fadeOutOpacity: 1,
    letterboxProgress: 1,
    snapped: false,
    skipping: false,
    done: false,
    pulsePhase: 0,
  });

  const internalRef = useRef({
    lastPhase: SCENE_PHASES.LOADING,
    lastWaiting: false,
    lastChimedGem: -1,
    slowMoStartElapsed: null,
    snapFired: false,
    skipStartElapsed: null,
    skipInitialFade: 1,
    chargeHum: null,
    completedCalled: false,
  });

  const skip = useCallback(() => {
    const tl = timelineRef.current;
    const state = internalRef.current;
    if (tl.done || tl.skipping) return;
    tl.skipping = true;
    state.skipStartElapsed = tl.elapsed;
    state.skipInitialFade = tl.fadeOutOpacity;
    if (state.chargeHum) {
      state.chargeHum.stop();
      state.chargeHum = null;
    }
    disposeSnapAudio();
  }, []);

  useEffect(() => {
    const tl = timelineRef.current;
    const state = internalRef.current;

    tl.phase = SCENE_PHASES.LOADING;
    tl.elapsed = 0;
    tl.simTime = 0;
    tl.timeScale = 1;
    tl.loadingProgress = 0;
    tl.revealProgress = 0;
    tl.chargeProgress = 0;
    tl.activeGemCount = 0;
    tl.slowMoProgress = 0;
    tl.snapProgress = 0;
    tl.explosionProgress = 0;
    tl.revealDashboardProgress = 0;
    tl.flashOpacity = 0;
    tl.fadeOutOpacity = 1;
    tl.letterboxProgress = 1;
    tl.snapped = false;
    tl.skipping = false;
    tl.done = false;
    tl.pulsePhase = 0;

    state.lastPhase = SCENE_PHASES.LOADING;
    state.lastWaiting = false;
    state.lastChimedGem = -1;
    state.slowMoStartElapsed = null;
    state.snapFired = false;
    state.skipStartElapsed = null;
    state.skipInitialFade = 1;
    state.completedCalled = false;

    let rafId = null;
    let lastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const finishOnce = () => {
      if (state.completedCalled) return;
      state.completedCalled = true;
      tl.done = true;
      tl.phase = SCENE_PHASES.DONE;
      if (state.chargeHum) {
        state.chargeHum.stop();
        state.chargeHum = null;
      }
      disposeSnapAudio();
      setPhase(SCENE_PHASES.DONE);
      onCompleteRef.current?.();
    };

    const tick = (nowTs) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowTs - lastTs) / 1000));
      lastTs = nowTs;
      tl.elapsed += dt;

      // Immediate skip fade-out branch
      if (tl.skipping) {
        const skipElapsed = tl.elapsed - (state.skipStartElapsed ?? tl.elapsed);
        const p = clamp01(skipElapsed / SKIP_FADE_DURATION);
        tl.fadeOutOpacity = state.skipInitialFade * (1 - easeOutCubic(p));
        tl.letterboxProgress = 1 - easeOutCubic(p);
        if (p >= 1) {
          finishOnce();
          return;
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      // Calm reduced-motion fallback timeline (no rapid flashes or shake)
      if (reducedMotion) {
        const ready = isSyncReadyRef.current || tl.elapsed >= SAFETY_SYNC_TIMEOUT_SEC;
        tl.simTime += dt * 0.4;
        if (tl.elapsed < 0.5) {
          tl.phase = SCENE_PHASES.LOADING;
          tl.loadingProgress = clamp01(tl.elapsed / 0.5);
        } else if (!ready) {
          tl.phase = SCENE_PHASES.CHARGING;
          tl.loadingProgress = 1;
          tl.revealProgress = 1;
          tl.chargeProgress = 0.78 + 0.12 * Math.sin(tl.elapsed * 2.5);
          tl.activeGemCount = 6;
          if (!state.lastWaiting) {
            state.lastWaiting = true;
            setIsWaitingForSync(true);
          }
        } else {
          if (state.slowMoStartElapsed === null) {
            state.slowMoStartElapsed = tl.elapsed;
            tl.snapped = true;
          }
          if (state.lastWaiting) {
            state.lastWaiting = false;
            setIsWaitingForSync(false);
          }
          const revealAge = tl.elapsed - state.slowMoStartElapsed;
          const p = clamp01(revealAge / 0.5);
          tl.phase = SCENE_PHASES.REVEAL_DASHBOARD;
          tl.revealDashboardProgress = p;
          tl.fadeOutOpacity = 1 - easeOutCubic(p);
          tl.letterboxProgress = 1 - easeOutCubic(p);
          if (p >= 1) {
            finishOnce();
            return;
          }
        }
        if (tl.phase !== state.lastPhase) {
          state.lastPhase = tl.phase;
          setPhase(tl.phase);
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      // Full widescreen slow-motion snap timeline
      const t = tl.elapsed;

      if (t < T_LOADING_END) {
        tl.phase = SCENE_PHASES.LOADING;
        tl.timeScale = 1;
        tl.loadingProgress = easeOutCubic(clamp01(t / T_LOADING_END));
      } else if (t < T_REVEAL_END) {
        tl.phase = SCENE_PHASES.REVEAL;
        tl.timeScale = 1;
        tl.loadingProgress = 1;
        tl.revealProgress = easeInOutCubic(
          clamp01((t - T_LOADING_END) / (T_REVEAL_END - T_LOADING_END))
        );
      } else if (state.slowMoStartElapsed === null) {
        // Scene 02: 6-Stone Energy Charging — holds smoothly until sync finishes
        tl.phase = SCENE_PHASES.CHARGING;
        tl.timeScale = 1.15;
        tl.loadingProgress = 1;
        tl.revealProgress = 1;

        if (!state.chargeHum) {
          state.chargeHum = startChargeHum();
        }

        const rawCharge = clamp01((t - T_REVEAL_END) / (T_MIN_CHARGE_END - T_REVEAL_END));
        const gemIndex = Math.min(5, Math.floor(rawCharge * 6));
        tl.activeGemCount = Math.min(6, Math.floor(rawCharge * 6.4));
        if (gemIndex > state.lastChimedGem && rawCharge > 0.04) {
          state.lastChimedGem = gemIndex;
          state.chargeHum?.triggerGemChime(gemIndex);
        }

        const readyToRelease =
          (t >= T_MIN_CHARGE_END && isSyncReadyRef.current) || t >= SAFETY_SYNC_TIMEOUT_SEC;

        if (readyToRelease) {
          state.slowMoStartElapsed = t;
          tl.chargeProgress = 1;
          tl.activeGemCount = 6;
          if (state.lastWaiting) {
            state.lastWaiting = false;
            setIsWaitingForSync(false);
          }
          if (state.chargeHum) {
            state.chargeHum.stop();
            state.chargeHum = null;
          }
          playSlowMoDrop();
        } else {
          const waiting = t >= T_MIN_CHARGE_END;
          if (waiting !== state.lastWaiting) {
            state.lastWaiting = waiting;
            setIsWaitingForSync(waiting);
          }
          tl.pulsePhase = Math.sin((t - T_MIN_CHARGE_END) * 5.2);
          tl.chargeProgress = waiting
            ? 0.91 + 0.09 * (0.5 + 0.5 * tl.pulsePhase)
            : easeInOutCubic(rawCharge);
          state.chargeHum?.setIntensity(tl.chargeProgress);
        }
      }

      // Scene 03 -> 05: Bullet-Time Slow-Mo -> Snap Impact -> 6-Color Cosmic Explosion -> Dashboard Reveal
      if (state.slowMoStartElapsed !== null) {
        const postRelease = t - state.slowMoStartElapsed;

        if (postRelease < SLOW_MO_DURATION) {
          // BULLET-TIME SLOW MOTION BEAT (0.10x time dilation before impact!)
          tl.phase = SCENE_PHASES.SLOW_MO;
          const p = clamp01(postRelease / SLOW_MO_DURATION);
          tl.slowMoProgress = easeSlowMoZoom(p);
          tl.timeScale = 0.1;
          tl.flashOpacity = p > 0.86 ? ((p - 0.86) / 0.14) * 0.25 : 0;
        } else if (postRelease < SLOW_MO_DURATION + SNAP_DURATION) {
          // THE SNAP IMPACT (slow-mo shockwave halo + golden sparks!)
          tl.phase = SCENE_PHASES.SNAP;
          tl.slowMoProgress = 1;
          if (!state.snapFired) {
            state.snapFired = true;
            tl.snapped = true;
            playSnapSound();
          }
          const snapAge = postRelease - SLOW_MO_DURATION;
          const p = clamp01(snapAge / SNAP_DURATION);
          // Expand halo initially in dramatic slow-mo then ramp into full speed
          tl.timeScale = 0.22 + p * 0.9;
          tl.snapProgress = easeSnapImpact(p);
          tl.flashOpacity =
            p < 0.22 ? 0.25 + (p / 0.22) * 0.7 : Math.max(0.12, (1 - (p - 0.22) / 0.78) * 0.95);
        } else if (postRelease < SLOW_MO_DURATION + SNAP_DURATION + EXPLOSION_DURATION) {
          // 6-COLOR COSMIC LIGHTNING & BEAM EXPLOSION (Frame 03!)
          tl.phase = SCENE_PHASES.EXPLOSION;
          tl.slowMoProgress = 1;
          tl.snapProgress = 1;
          tl.timeScale = 1.25;
          const expAge = postRelease - SLOW_MO_DURATION - SNAP_DURATION;
          const p = clamp01(expAge / EXPLOSION_DURATION);
          tl.explosionProgress = easeOutCubic(p);
          tl.flashOpacity = Math.max(0, 0.22 * (1 - p * 1.5)) + (p > 0.82 ? ((p - 0.82) / 0.18) * 0.35 : 0);
        } else {
          // REVEAL DASHBOARD
          tl.phase = SCENE_PHASES.REVEAL_DASHBOARD;
          tl.slowMoProgress = 1;
          tl.snapProgress = 1;
          tl.explosionProgress = 1;
          tl.timeScale = 1;
          const revAge = postRelease - SLOW_MO_DURATION - SNAP_DURATION - EXPLOSION_DURATION;
          const p = clamp01(revAge / REVEAL_DASHBOARD_DURATION);
          tl.revealDashboardProgress = p;
          tl.flashOpacity = Math.max(0, 0.35 * (1 - p * 1.6));
          tl.fadeOutOpacity = 1 - easeInOutCubic(p);
          tl.letterboxProgress = 1 - easeOutCubic(p);
          if (p >= 1) {
            finishOnce();
            return;
          }
        }
      }

      tl.simTime += dt * tl.timeScale;

      if (tl.phase !== state.lastPhase) {
        state.lastPhase = tl.phase;
        setPhase(tl.phase);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (state.chargeHum) {
        state.chargeHum.stop();
        state.chargeHum = null;
      }
      disposeSnapAudio();
    };
  }, [reducedMotion]);

  return {
    phase,
    isWaitingForSync,
    timelineRef,
    skip,
  };
}
