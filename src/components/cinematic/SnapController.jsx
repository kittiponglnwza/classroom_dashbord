import { useEffect, useRef, useState, useCallback } from 'react';
import gsap from 'gsap';
import { startChargeHum, playSnapSound, disposeSnapAudio } from '../../utils/snapAudio';

export const SCENE_PHASES = {
  LOADING: 'loading',
  REVEAL: 'reveal',
  CHARGING: 'charging',
  SNAP: 'snap',
  EXPLOSION: 'explosion',
  REVEAL_DASHBOARD: 'reveal_dashboard',
  DONE: 'done',
};

const T_LOADING_END = 0.6;
const T_REVEAL_END = 1.5;
const T_MIN_CHARGE_END = 2.35;
const SAFETY_SYNC_TIMEOUT_SEC = 12.0;

const SNAP_DURATION = 0.22;
const EXPLOSION_DURATION = 0.65;
const REVEAL_DASHBOARD_DURATION = 0.78;
const SKIP_FADE_DURATION = 0.24;

const easeOutCubic = gsap.parseEase('power3.out');
const easeInOutCubic = gsap.parseEase('power2.inOut');
const easeSnapImpact = gsap.parseEase('back.out(1.7)');

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/**
 * Orchestrates the 6-scene Crimson Gold Gauntlet snap sequence with real sync gating.
 * Per-frame values live on `timelineRef` to avoid 60fps React re-renders;
 * React `phase` state updates only at scene boundary transitions.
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
    loadingProgress: 0,
    revealProgress: 0,
    chargeProgress: 0,
    snapProgress: 0,
    explosionProgress: 0,
    flashOpacity: 0,
    fadeOutOpacity: 1,
    snapped: false,
    skipping: false,
    done: false,
    pulsePhase: 0,
  });

  const internalRef = useRef({
    lastPhase: SCENE_PHASES.LOADING,
    lastWaiting: false,
    snapStartElapsed: null,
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

    // Reset timeline state at mount
    tl.phase = SCENE_PHASES.LOADING;
    tl.elapsed = 0;
    tl.loadingProgress = 0;
    tl.revealProgress = 0;
    tl.chargeProgress = 0;
    tl.snapProgress = 0;
    tl.explosionProgress = 0;
    tl.flashOpacity = 0;
    tl.fadeOutOpacity = 1;
    tl.snapped = false;
    tl.skipping = false;
    tl.done = false;
    tl.pulsePhase = 0;

    state.lastPhase = SCENE_PHASES.LOADING;
    state.lastWaiting = false;
    state.snapStartElapsed = null;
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
        if (tl.elapsed < 0.55) {
          tl.phase = SCENE_PHASES.LOADING;
          tl.loadingProgress = clamp01(tl.elapsed / 0.55);
        } else if (!ready) {
          tl.phase = SCENE_PHASES.CHARGING;
          tl.loadingProgress = 1;
          tl.chargeProgress = 0.75 + 0.15 * Math.sin(tl.elapsed * 3.0);
          if (!state.lastWaiting) {
            state.lastWaiting = true;
            setIsWaitingForSync(true);
          }
        } else {
          if (state.snapStartElapsed === null) {
            state.snapStartElapsed = tl.elapsed;
            tl.snapped = true;
          }
          if (state.lastWaiting) {
            state.lastWaiting = false;
            setIsWaitingForSync(false);
          }
          const revealAge = tl.elapsed - state.snapStartElapsed;
          const p = clamp01(revealAge / 0.45);
          tl.phase = SCENE_PHASES.REVEAL_DASHBOARD;
          tl.fadeOutOpacity = 1 - easeOutCubic(p);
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

      // Full 6-scene cinematic timeline
      const t = tl.elapsed;

      if (t < T_LOADING_END) {
        tl.phase = SCENE_PHASES.LOADING;
        tl.loadingProgress = easeOutCubic(clamp01(t / T_LOADING_END));
      } else if (t < T_REVEAL_END) {
        tl.phase = SCENE_PHASES.REVEAL;
        tl.loadingProgress = 1;
        tl.revealProgress = easeInOutCubic(
          clamp01((t - T_LOADING_END) / (T_REVEAL_END - T_LOADING_END))
        );
      } else if (state.snapStartElapsed === null) {
        // Scene 03: Energy Charging — holds smoothly until sync finishes (or safety timeout)
        tl.phase = SCENE_PHASES.CHARGING;
        tl.loadingProgress = 1;
        tl.revealProgress = 1;

        if (!state.chargeHum) {
          state.chargeHum = startChargeHum();
        }

        const rawCharge = clamp01((t - T_REVEAL_END) / (T_MIN_CHARGE_END - T_REVEAL_END));
        const readyToSnap = (t >= T_MIN_CHARGE_END && isSyncReadyRef.current) || t >= SAFETY_SYNC_TIMEOUT_SEC;

        if (readyToSnap) {
          state.snapStartElapsed = t;
          tl.chargeProgress = 1;
          tl.snapped = true;
          if (state.lastWaiting) {
            state.lastWaiting = false;
            setIsWaitingForSync(false);
          }
          if (state.chargeHum) {
            state.chargeHum.stop();
            state.chargeHum = null;
          }
          playSnapSound();
        } else {
          // If still syncing past target time, hold a breathing high-charge plateau
          const waiting = t >= T_MIN_CHARGE_END;
          if (waiting !== state.lastWaiting) {
            state.lastWaiting = waiting;
            setIsWaitingForSync(waiting);
          }
          tl.pulsePhase = Math.sin((t - T_MIN_CHARGE_END) * 4.5);
          tl.chargeProgress = waiting
            ? 0.92 + 0.08 * (0.5 + 0.5 * tl.pulsePhase)
            : easeInOutCubic(rawCharge);
          state.chargeHum?.setIntensity(tl.chargeProgress);
        }
      }

      // Scenes 04 -> 06 once snap has fired
      if (state.snapStartElapsed !== null) {
        const postSnap = t - state.snapStartElapsed;

        if (postSnap < SNAP_DURATION) {
          tl.phase = SCENE_PHASES.SNAP;
          const p = clamp01(postSnap / SNAP_DURATION);
          tl.snapProgress = easeSnapImpact(p);
          // Sharp white-gold flash peaking right at impact (p ~ 0.35) then tapering
          tl.flashOpacity = p < 0.35 ? (p / 0.35) * 0.88 : (1 - (p - 0.35) / 0.65) * 0.88;
        } else if (postSnap < SNAP_DURATION + EXPLOSION_DURATION) {
          tl.phase = SCENE_PHASES.EXPLOSION;
          tl.snapProgress = 1;
          const expAge = postSnap - SNAP_DURATION;
          const p = clamp01(expAge / EXPLOSION_DURATION);
          tl.explosionProgress = easeOutCubic(p);
          tl.flashOpacity = Math.max(0, 0.25 * (1 - p * 1.4));
        } else {
          tl.phase = SCENE_PHASES.REVEAL_DASHBOARD;
          tl.snapProgress = 1;
          tl.explosionProgress = 1;
          tl.flashOpacity = 0;
          const revAge = postSnap - SNAP_DURATION - EXPLOSION_DURATION;
          const p = clamp01(revAge / REVEAL_DASHBOARD_DURATION);
          tl.fadeOutOpacity = 1 - easeInOutCubic(p);
          if (p >= 1) {
            finishOnce();
            return;
          }
        }
      }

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
