/**
 * Web Audio API synthesizer for the Crimson Gold Gauntlet Finger Snap.
 * Zero external audio assets required; works offline and fails safely in headless/jsdom environments.
 */

let sharedCtx = null;
const activeStopCallbacks = new Set();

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
 * Starts a subtle rising golden energy charge hum and shimmer for Scene 03.
 * Returns a `{ setIntensity(0..1), stop() }` controller.
 */
export function startChargeHum() {
  const noopHandle = {
    setIntensity: () => {},
    stop: () => {},
  };

  const ctx = ensureContext();
  if (!ctx) return noopHandle;

  try {
    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.connect(ctx.destination);

    // Warm sub-harmonic drone
    const baseOsc = ctx.createOscillator();
    baseOsc.type = 'sawtooth';
    baseOsc.frequency.setValueAtTime(65, now);

    const baseFilter = ctx.createBiquadFilter();
    baseFilter.type = 'lowpass';
    baseFilter.frequency.setValueAtTime(180, now);
    baseFilter.Q.setValueAtTime(3.2, now);

    // Crystalline golden shimmer overtone
    const shimmerOsc = ctx.createOscillator();
    shimmerOsc.type = 'sine';
    shimmerOsc.frequency.setValueAtTime(440, now);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.15, now);

    baseOsc.connect(baseFilter);
    baseFilter.connect(masterGain);
    shimmerOsc.connect(shimmerGain);
    shimmerGain.connect(masterGain);

    baseOsc.start(now);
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
        masterGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
        baseOsc.stop(t + 0.09);
        shimmerOsc.stop(t + 0.09);
      } catch {
        // Ignore already-stopped nodes
      }
    };

    const setIntensity = (value) => {
      if (stopped) return;
      const clamped = Math.max(0, Math.min(1, Number(value) || 0));
      try {
        const t = ctx.currentTime;
        const targetGain = 0.001 + clamped * 0.085;
        masterGain.gain.setTargetAtTime(targetGain, t, 0.06);
        baseOsc.frequency.setTargetAtTime(65 + clamped * 55, t, 0.08);
        baseFilter.frequency.setTargetAtTime(180 + clamped * 760, t, 0.08);
        shimmerOsc.frequency.setTargetAtTime(440 + clamped * 440, t, 0.08);
      } catch {
        // Ignore scheduling errors
      }
    };

    activeStopCallbacks.add(stop);
    return { setIntensity, stop };
  } catch {
    return noopHandle;
  }
}

/**
 * Plays the synchronized multi-layered Crimson Gold finger snap sound.
 */
export function playSnapSound() {
  const ctx = ensureContext();
  if (!ctx) return false;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.9, now);
    master.connect(ctx.destination);

    // 1. Crisp transient snap crack (bandpass noise burst at 2.4 kHz + 15ms click)
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * 0.09));
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.012));
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;

    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'bandpass';
    snapFilter.frequency.setValueAtTime(2400, now);
    snapFilter.Q.setValueAtTime(2.6, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(1.15, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    noiseSrc.connect(snapFilter);
    snapFilter.connect(noiseGain);
    noiseGain.connect(master);
    noiseSrc.start(now);

    // Sharp mechanical 15ms click
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(1650, now);
    clickOsc.frequency.exponentialRampToValueAtTime(420, now + 0.015);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.55, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

    clickOsc.connect(clickGain);
    clickGain.connect(master);
    clickOsc.start(now);
    clickOsc.stop(now + 0.02);

    // 2. Metallic gold ring chime (1850 Hz + 2770 Hz)
    const chimeFreqs = [1850, 2770];
    const chimeNodes = chimeFreqs.map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(idx === 0 ? 0.24 : 0.14, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.55);

      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.58);
      return osc;
    });

    // 3. Sub-bass shockwave boom (120 Hz -> 34 Hz over 0.45s)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(120, now);
    subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.45);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.65, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

    subOsc.connect(subGain);
    subGain.connect(master);
    subOsc.start(now);
    subOsc.stop(now + 0.58);

    // 4. Golden harmonic tail fading over ~1.1s
    const tailOsc = ctx.createOscillator();
    tailOsc.type = 'triangle';
    tailOsc.frequency.setValueAtTime(523.25, now + 0.01);
    tailOsc.frequency.exponentialRampToValueAtTime(261.63, now + 1.1);

    const tailFilter = ctx.createBiquadFilter();
    tailFilter.type = 'lowpass';
    tailFilter.frequency.setValueAtTime(1400, now);
    tailFilter.frequency.exponentialRampToValueAtTime(280, now + 1.1);

    const tailGain = ctx.createGain();
    tailGain.gain.setValueAtTime(0.16, now + 0.01);
    tailGain.gain.exponentialRampToValueAtTime(0.0005, now + 1.1);

    tailOsc.connect(tailFilter);
    tailFilter.connect(tailGain);
    tailGain.connect(master);
    tailOsc.start(now + 0.01);
    tailOsc.stop(now + 1.12);

    const stopAll = () => {
      activeStopCallbacks.delete(stopAll);
      try {
        master.disconnect();
        noiseSrc.stop();
        clickOsc.stop();
        subOsc.stop();
        tailOsc.stop();
        chimeNodes.forEach((n) => n.stop());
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
