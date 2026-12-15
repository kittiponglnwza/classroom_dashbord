/**
 * Web Audio API cinema foley & VFX synthesizer for the Cosmic Gauntlet Slow-Motion Finger Snap.
 * Features:
 * - 6-Stone sequential crystalline activation chimes + rising plasma reactor charge drone
 * - Bullet-time slow-motion sub-bass vacuum drop & reverse energy inhale before impact
 * - Heavy metallic finger-snap CRACK + seismic shockwave bass + crackling 6-color cosmic thunder
 * Zero external audio downloads required; works offline and no-ops safely in headless/jsdom tests.
 */

let sharedCtx = null;
const activeStopCallbacks = new Set();

const GEM_FREQUENCIES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]; // C5 D5 E5 G5 A5 C6

function getAudioContextClass() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function ensureContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return null;
  try {
    if (!sharedCtx || sharedCtx.state === 'closed') {
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === 'suspended' && typeof sharedCtx.resume === 'function') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks / resumes the shared AudioContext during a user gesture (Login click / Preview click).
 */
export function primeSnapAudio() {
  const ctx = ensureContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts the rising 6-stone cosmic power charge drone + plasma pulse.
 * Returns `{ setIntensity(0..1), triggerGemChime(0..5), stop() }`.
 */
export function startChargeHum() {
  const noopHandle = {
    setIntensity: () => {},
    triggerGemChime: () => {},
    stop: () => {},
  };

  const ctx = ensureContext();
  if (!ctx) return noopHandle;

  try {
    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.connect(ctx.destination);

    // Deep reactor sawtooth bass
    const baseOsc = ctx.createOscillator();
    baseOsc.type = 'sawtooth';
    baseOsc.frequency.setValueAtTime(54, now);

    // Sub-octave sine anchor
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(42, now);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.45, now);

    const baseFilter = ctx.createBiquadFilter();
    baseFilter.type = 'lowpass';
    baseFilter.frequency.setValueAtTime(160, now);
    baseFilter.Q.setValueAtTime(4.0, now);

    // High-voltage harmonic shimmer fifth
    const shimmerOsc = ctx.createOscillator();
    shimmerOsc.type = 'triangle';
    shimmerOsc.frequency.setValueAtTime(330, now);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.14, now);

    baseOsc.connect(baseFilter);
    baseFilter.connect(masterGain);
    subOsc.connect(subGain);
    subGain.connect(masterGain);
    shimmerOsc.connect(shimmerGain);
    shimmerGain.connect(masterGain);

    baseOsc.start(now);
    subOsc.start(now);
    shimmerOsc.start(now);

    let stopped = false;

    const stop = () => {
      if (stopped) return;
      stopped = true;
      activeStopCallbacks.delete(stop);
      try {
        const t = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(t);
        masterGain.gain.setValueAtTime(Math.max(masterGain.gain.value, 0.0001), t);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        baseOsc.stop(t + 0.07);
        subOsc.stop(t + 0.07);
        shimmerOsc.stop(t + 0.07);
      } catch {
        // Ignore already-stopped nodes
      }
    };

    const setIntensity = (value) => {
      if (stopped) return;
      const clamped = Math.max(0, Math.min(1, Number(value) || 0));
      try {
        const t = ctx.currentTime;
        const targetGain = 0.002 + clamped * 0.13;
        masterGain.gain.setTargetAtTime(targetGain, t, 0.05);
        baseOsc.frequency.setTargetAtTime(54 + clamped * 68, t, 0.07);
        subOsc.frequency.setTargetAtTime(42 + clamped * 38, t, 0.07);
        baseFilter.frequency.setTargetAtTime(160 + clamped * 1150, t, 0.07);
        shimmerOsc.frequency.setTargetAtTime(330 + clamped * 550, t, 0.07);
      } catch {
        // Ignore scheduling errors
      }
    };

    const triggerGemChime = (gemIndex = 0) => {
      if (stopped) return;
      try {
        const t = ctx.currentTime;
        const freq = GEM_FREQUENCIES[Math.abs(gemIndex) % GEM_FREQUENCIES.length];

        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t + 0.24);

        const overtone = ctx.createOscillator();
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, t);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.085, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.32);

        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.03, t);
        g2.gain.exponentialRampToValueAtTime(0.0005, t + 0.22);

        osc.connect(g);
        overtone.connect(g2);
        g.connect(ctx.destination);
        g2.connect(ctx.destination);

        osc.start(t);
        overtone.start(t);
        osc.stop(t + 0.34);
        overtone.stop(t + 0.24);
      } catch {
        // Ignore gem chime errors
      }
    };

    activeStopCallbacks.add(stop);
    return { setIntensity, triggerGemChime, stop };
  } catch {
    return noopHandle;
  }
}

/**
 * Plays the dramatic Bullet-Time Slow-Motion time-dilation sub-drop & reverse energy inhale
 * (~0.52s duration) right before the finger snap impact.
 */
export function playSlowMoDrop() {
  const ctx = ensureContext();
  if (!ctx) return false;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.85, now);
    master.connect(ctx.destination);

    // 1. Time-dilation sub-bass vacuum drop (175 Hz -> 27 Hz, then cuts into dramatic silence)
    const dropOsc = ctx.createOscillator();
    dropOsc.type = 'sine';
    dropOsc.frequency.setValueAtTime(175, now);
    dropOsc.frequency.exponentialRampToValueAtTime(27, now + 0.42);

    const dropGain = ctx.createGain();
    dropGain.gain.setValueAtTime(0.48, now);
    dropGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.46);

    dropOsc.connect(dropGain);
    dropGain.connect(master);
    dropOsc.start(now);
    dropOsc.stop(now + 0.48);

    // 2. Reverse energy inhale swoosh converging onto the fingertips, cutting silent at 0.47s
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.46));
    const inhaleBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = inhaleBuf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      const progress = i / len;
      const env = Math.pow(progress, 2.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const inhaleSrc = ctx.createBufferSource();
    inhaleSrc.buffer = inhaleBuf;

    const inhaleFilter = ctx.createBiquadFilter();
    inhaleFilter.type = 'bandpass';
    inhaleFilter.frequency.setValueAtTime(320, now);
    inhaleFilter.frequency.exponentialRampToValueAtTime(3400, now + 0.44);
    inhaleFilter.Q.setValueAtTime(3.0, now);

    const inhaleGain = ctx.createGain();
    inhaleGain.gain.setValueAtTime(0.26, now);
    inhaleGain.gain.linearRampToValueAtTime(0.42, now + 0.41);
    inhaleGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.465);

    inhaleSrc.connect(inhaleFilter);
    inhaleFilter.connect(inhaleGain);
    inhaleGain.connect(master);
    inhaleSrc.start(now);
    inhaleSrc.stop(now + 0.47);

    const stopDrop = () => {
      activeStopCallbacks.delete(stopDrop);
      try {
        master.disconnect();
        dropOsc.stop();
        inhaleSrc.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    };
    activeStopCallbacks.add(stopDrop);
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays the synchronized heavy armored Finger Snap CRACK + seismic shockwave + 6-stone cosmic thunder.
 */
export function playSnapSound() {
  const ctx = ensureContext();
  if (!ctx) return false;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.95, now);
    master.connect(ctx.destination);

    // 1. Razor-sharp armored finger-snap CRACK (dual-band transient burst + percussive wood/metal snap)
    const snapLen = Math.max(1, Math.floor(ctx.sampleRate * 0.11));
    const snapBuffer = ctx.createBuffer(1, snapLen, ctx.sampleRate);
    const snapData = snapBuffer.getChannelData(0);
    for (let i = 0; i < snapLen; i += 1) {
      snapData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.011));
    }

    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = snapBuffer;

    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'bandpass';
    snapFilter.frequency.setValueAtTime(2550, now);
    snapFilter.Q.setValueAtTime(2.4, now);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(1.3, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    snapSrc.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(master);
    snapSrc.start(now);

    // Ultra-crisp 14ms transient snap pop
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(2200, now);
    clickOsc.frequency.exponentialRampToValueAtTime(380, now + 0.014);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.75, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

    clickOsc.connect(clickGain);
    clickGain.connect(master);
    clickOsc.start(now);
    clickOsc.stop(now + 0.02);

    // 2. Metallic gauntlet plate resonance chime
    const chimeNodes = [1760, 2637].map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(idx === 0 ? 0.25 : 0.15, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.62);

      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.65);
      return osc;
    });

    // 3. Seismic shockwave sub-bass boom (135 Hz -> 29 Hz)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(135, now);
    subOsc.frequency.exponentialRampToValueAtTime(29, now + 0.56);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.78, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);

    subOsc.connect(subGain);
    subGain.connect(master);
    subOsc.start(now);
    subOsc.stop(now + 0.68);

    // 4. 6-Color Cosmic Lightning & Thunder Crackle (0.04s -> 1.15s)
    const thunderLen = Math.max(1, Math.floor(ctx.sampleRate * 1.1));
    const thunderBuf = ctx.createBuffer(1, thunderLen, ctx.sampleRate);
    const tData = thunderBuf.getChannelData(0);
    for (let i = 0; i < thunderLen; i += 1) {
      const sec = i / ctx.sampleRate;
      // Organic crackling lightning bursts layered over rolling thunder decay
      const burstMask =
        Math.sin(sec * 64) > 0.68 || Math.sin(sec * 147) > 0.82 ? 1.35 : 0.35;
      tData[i] = (Math.random() * 2 - 1) * Math.exp(-sec * 2.4) * burstMask;
    }

    const thunderSrc = ctx.createBufferSource();
    thunderSrc.buffer = thunderBuf;

    const thunderFilter = ctx.createBiquadFilter();
    thunderFilter.type = 'bandpass';
    thunderFilter.frequency.setValueAtTime(1450, now + 0.03);
    thunderFilter.frequency.exponentialRampToValueAtTime(240, now + 1.1);
    thunderFilter.Q.setValueAtTime(0.9, now + 0.03);

    const thunderGain = ctx.createGain();
    thunderGain.gain.setValueAtTime(0.38, now + 0.03);
    thunderGain.gain.exponentialRampToValueAtTime(0.001, now + 1.12);

    thunderSrc.connect(thunderFilter);
    thunderFilter.connect(thunderGain);
    thunderGain.connect(master);
    thunderSrc.start(now + 0.03);

    // 5. Lush cosmic chordal tail (C4 + G4 + D5)
    const chordNodes = [261.63, 392.0, 587.33].map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.98, now + 1.35);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, now + 0.02);
      lp.frequency.exponentialRampToValueAtTime(320, now + 1.35);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.09 / (idx + 1), now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 1.35);

      osc.connect(lp);
      lp.connect(g);
      g.connect(master);
      osc.start(now + 0.02);
      osc.stop(now + 1.38);
      return osc;
    });

    const stopAll = () => {
      activeStopCallbacks.delete(stopAll);
      try {
        master.disconnect();
        snapSrc.stop();
        clickOsc.stop();
        subOsc.stop();
        thunderSrc.stop();
        chimeNodes.forEach((n) => n.stop());
        chordNodes.forEach((n) => n.stop());
      } catch {
        // Ignore already-stopped nodes
      }
    };
    activeStopCallbacks.add(stopAll);
    return true;
  } catch {
    return false;
  }
}

/**
 * Stops any active sound generators and releases audio resources cleanly.
 */
export function disposeSnapAudio() {
  const callbacks = Array.from(activeStopCallbacks);
  callbacks.forEach((stop) => {
    try {
      stop();
    } catch {
      // Ignore cleanup errors
    }
  });
  activeStopCallbacks.clear();
}
