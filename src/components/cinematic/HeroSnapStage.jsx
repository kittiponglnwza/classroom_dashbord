import { useEffect, useMemo, useRef } from 'react';
import { SCENE_PHASES } from './SnapController';
import { isMobileViewport } from '../../utils/cinematicPrefs';

const FRAME_URLS = {
  ready: '/cinematic/hero-ready.webp',
  charge: '/cinematic/hero-charge.webp',
  snap: '/cinematic/hero-snap.webp',
};

// Calibrated directly against the 16:9 hero widescreen keyframes (1344x756)
const PINCH_POINT = { x: 0.347, y: 0.335 };
const FOCAL_CENTER = { x: 0.435, y: 0.41 };

const GEMS = [
  { name: 'power', x: 0.256, y: 0.432, color: '#c084fc', core: '#f5d0fe', angles: [-2.02, 1.88] },
  { name: 'space', x: 0.27, y: 0.44, color: '#38bdf8', core: '#e0f2fe', angles: [-0.46, 3.05] },
  { name: 'reality', x: 0.29, y: 0.456, color: '#fb7185', core: '#ffe4e6', angles: [0.58, -2.52] },
  { name: 'soul', x: 0.312, y: 0.476, color: '#fb923c', core: '#ffedd5', angles: [-1.14, 1.36] },
  { name: 'mind', x: 0.27, y: 0.522, color: '#facc15', core: '#fef9c3', angles: [2.58] },
  { name: 'time', x: 0.346, y: 0.486, color: '#34d399', core: '#d1fae5', angles: [0.46, -2.26] },
];

function createSeededRandom(initialSeed) {
  let state = initialSeed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function drawRadialGlow(ctx, x, y, radius, innerColor, outerColor, alpha = 1) {
  if (alpha <= 0.002 || radius <= 0.5) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.38, outerColor);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawJaggedLightning(ctx, x1, y1, x2, y2, color, coreColor, width, jitterSeed, segments = 14) {
  const rand = createSeededRandom(jitterSeed);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  const pts = [{ x: x1, y: y1 }];
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const offset = (rand() - 0.5) * len * 0.085 * envelope;
    pts.push({
      x: x1 + dx * t + nx * offset,
      y: y1 + dy * t + ny * offset,
    });
  }
  pts.push({ x: x2, y: y2 });

  // Outer colored plasma glow
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = width * 4.5;
  ctx.lineWidth = width * 2.4;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();

  // Mid vivid bolt
  ctx.shadowBlur = width * 2.0;
  ctx.lineWidth = width * 1.15;
  ctx.globalAlpha = 0.9;
  ctx.stroke();

  // White-hot inner core
  ctx.strokeStyle = coreColor;
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1.2, width * 0.45);
  ctx.globalAlpha = 0.96;
  ctx.stroke();

  // Secondary fork branches
  for (let i = 3; i < segments - 2; i += 4) {
    if (rand() > 0.35) {
      const origin = pts[i];
      const branchAngle = Math.atan2(dy, dx) + (rand() > 0.5 ? 0.48 : -0.48);
      const branchLen = len * (0.14 + rand() * 0.16);
      const bx = origin.x + Math.cos(branchAngle) * branchLen;
      const by = origin.y + Math.sin(branchAngle) * branchLen;
      const midX = (origin.x + bx) * 0.5 + (rand() - 0.5) * 18;
      const midY = (origin.y + by) * 0.5 + (rand() - 0.5) * 18;

      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, width * 0.65);
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(midX, midY);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawVolumetricBeam(ctx, x1, y1, angle, length, color, coreColor, thickness, alpha) {
  if (alpha <= 0.01) return;
  const x2 = x1 + Math.cos(angle) * length;
  const y2 = y1 + Math.sin(angle) * length;

  ctx.save();
  ctx.lineCap = 'round';

  // Wide soft atmospheric beam
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = thickness * 2.2;
  ctx.lineWidth = thickness * 2.4;
  ctx.globalAlpha = alpha * 0.28;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Focused inner laser core
  ctx.strokeStyle = coreColor;
  ctx.shadowBlur = thickness * 0.9;
  ctx.lineWidth = Math.max(1.5, thickness * 0.52);
  ctx.globalAlpha = alpha * 0.78;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.restore();
}

export default function HeroSnapStage({ timelineRef, onAssetError }) {
  const canvasRef = useRef(null);
  const imagesRef = useRef({ ready: null, charge: null, snap: null });
  const isMobile = useMemo(() => isMobileViewport(), []);

  const particles = useMemo(() => {
    const rand = createSeededRandom(20261215);
    const emberCount = isMobile ? 45 : 95;
    const sparkNeedleCount = isMobile ? 34 : 56;

    const embers = Array.from({ length: emberCount }, () => ({
      x: rand(),
      y: rand(),
      vx: (rand() - 0.42) * 0.045,
      vy: -(0.035 + rand() * 0.085),
      size: 1.2 + rand() * 2.8,
      hue: rand() > 0.3 ? '#fbbf24' : '#fb7185',
      phase: rand() * Math.PI * 2,
    }));

    const needles = Array.from({ length: sparkNeedleCount }, (_, idx) => {
      const baseAngle = (idx / sparkNeedleCount) * Math.PI * 2;
      return {
        angle: baseAngle + (rand() - 0.5) * 0.11,
        speed: 0.55 + rand() * 0.85,
        length: 0.03 + rand() * 0.065,
        width: 1.1 + rand() * 1.8,
        delay: rand() * 0.14,
      };
    });

    return { embers, needles };
  }, [isMobile]);

  const particlesRef = useRef(particles);
  useEffect(() => {
    particlesRef.current = particles;
  }, [particles]);

  // Preload the 3 photorealistic widescreen hero keyframes
  useEffect(() => {
    let cancelled = false;
    let readyFailed = false;

    const loadImg = (key, url) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (!cancelled) {
          imagesRef.current[key] = img;
        }
      };
      img.onerror = () => {
        if (cancelled) return;
        if (key === 'ready' && !readyFailed) {
          readyFailed = true;
          onAssetError?.();
        }
      };
      img.src = url;
    };

    loadImg('ready', FRAME_URLS.ready);
    loadImg('charge', FRAME_URLS.charge);
    loadImg('snap', FRAME_URLS.snap);

    return () => {
      cancelled = true;
    };
  }, [onAssetError]);

  // 60 FPS Cinema Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onAssetError?.();
      return undefined;
    }

    let rafId = null;
    let lastSimTime = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const renderFrame = () => {
      const tl = timelineRef.current;
      const w = canvas.width;
      const h = canvas.height;
      const minDim = Math.min(w, h);
      const maxDim = Math.hypot(w, h);

      const simDt = Math.max(0, tl.simTime - lastSimTime);
      lastSimTime = tl.simTime;

      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#050507';
      ctx.fillRect(0, 0, w, h);

      const imgReady = imagesRef.current.ready;
      const imgCharge = imagesRef.current.charge || imgReady;
      const imgSnap = imagesRef.current.snap || imgCharge;

      // Camera Zoom, Focal Drift & Impact Shake
      let zoom;
      let focusX = FOCAL_CENTER.x;
      let focusY = FOCAL_CENTER.y;
      let shakeX = 0;
      let shakeY = 0;

      if (tl.phase === SCENE_PHASES.LOADING) {
        zoom = 1.0 + tl.loadingProgress * 0.015;
      } else if (tl.phase === SCENE_PHASES.REVEAL) {
        zoom = 1.015 + tl.revealProgress * 0.035;
      } else if (tl.phase === SCENE_PHASES.CHARGING) {
        zoom = 1.05 + tl.chargeProgress * 0.04;
        focusX = FOCAL_CENTER.x - tl.chargeProgress * 0.018;
        const chargeTremor = Math.max(0, tl.chargeProgress - 0.6) * minDim * 0.0028;
        shakeX = Math.sin(tl.elapsed * 46) * chargeTremor;
        shakeY = Math.cos(tl.elapsed * 53) * chargeTremor * 0.8;
      } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
        // Bullet-time push-in toward his raised gauntlet & eyes!
        const p = tl.slowMoProgress;
        zoom = 1.09 + p * 0.075;
        focusX = FOCAL_CENTER.x - 0.018 - p * 0.032;
        focusY = FOCAL_CENTER.y - p * 0.018;
      } else if (tl.phase === SCENE_PHASES.SNAP) {
        const p = tl.snapProgress;
        const decay = Math.pow(1 - p, 1.8);
        zoom = 1.165 - p * 0.055;
        focusX = FOCAL_CENTER.x - 0.05 + p * 0.025;
        focusY = FOCAL_CENTER.y - 0.018 + p * 0.01;
        shakeX = Math.sin(tl.elapsed * 78) * minDim * 0.014 * decay;
        shakeY = Math.cos(tl.elapsed * 85) * minDim * 0.011 * decay;
      } else {
        // EXPLOSION & REVEAL_DASHBOARD: pull back wide to showcase 6-color cosmic beams
        const p = tl.explosionProgress;
        zoom = 1.11 - p * 0.065;
        focusX = FOCAL_CENTER.x - 0.025 + p * 0.025;
        const rumble = (1 - p * 0.75) * minDim * 0.0032;
        shakeX = Math.sin(tl.elapsed * 58) * rumble;
        shakeY = Math.cos(tl.elapsed * 63) * rumble;
      }

      // Compute responsive 16:9 image rect that keeps BOTH his gauntlet (0.24) and face (0.60) visible even on mobile portrait
      const imgAspect = imgReady ? imgReady.naturalWidth / (imgReady.naturalHeight || 1) : 16 / 9;
      const viewAspect = w / h;
      let baseW;
      let baseH;
      if (viewAspect >= imgAspect) {
        baseW = w;
        baseH = w / imgAspect;
      } else if (viewAspect < 0.82) {
        // Portrait phones: cap crop so at least ~46% of 16:9 horizontal width stays in frame
        baseW = Math.min(h * imgAspect, w / 0.46);
        baseH = baseW / imgAspect;
      } else {
        baseH = h;
        baseW = h * imgAspect;
      }

      const drawW = baseW * zoom;
      const drawH = baseH * zoom;
      let drawX = w * 0.5 - focusX * drawW + shakeX;
      let drawY = h * 0.5 - focusY * drawH + shakeY;

      // Clamp horizontal edges when wider than screen; center smoothly if portrait letterboxed
      if (drawW >= w) {
        drawX = Math.min(0, Math.max(w - drawW, drawX));
      } else {
        drawX = (w - drawW) * 0.5 + shakeX;
      }
      if (drawH >= h) {
        drawY = Math.min(0, Math.max(h - drawH, drawY));
      } else {
        drawY = (h - drawH) * 0.5 + shakeY;
      }

      const project = (nx, ny) => ({
        x: drawX + nx * drawW,
        y: drawY + ny * drawH,
      });

      // 1. Render Cross-Faded Photorealistic Character Keyframes:
      //    - REVEAL / CHARGING / SLOW_MO -> Frame 1 (Ready) with subtle warm rim buildup
      //    - SNAP -> Frame 2 (The Snap starburst & shockwave halo)
      //    - EXPLOSION / REVEAL_DASHBOARD -> Frame 3 (6-Color Cosmic Effect & confident smirk)
      if (imgReady) {
        const heroOpacity =
          tl.phase === SCENE_PHASES.LOADING ? 0.35 + tl.loadingProgress * 0.65 : 1;

        ctx.save();
        ctx.globalAlpha = heroOpacity;
        ctx.drawImage(imgReady, drawX, drawY, drawW, drawH);

        // Subtle warm pre-ignition blend during late CHARGING / SLOW_MO, then full Frame 2 on SNAP!
        let frame2Alpha = 0;
        if (tl.phase === SCENE_PHASES.CHARGING) {
          frame2Alpha = tl.chargeProgress * 0.24;
        } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
          frame2Alpha = 0.24 + tl.slowMoProgress * 0.22;
        } else if (tl.snapped) {
          frame2Alpha = 1;
        }
        if (frame2Alpha > 0.01 && imgCharge) {
          ctx.globalAlpha = frame2Alpha * heroOpacity;
          ctx.drawImage(imgCharge, drawX, drawY, drawW, drawH);
        }

        // Surge into Frame 3 (Full 6-Color Cosmic Beams) as SNAP transitions into EXPLOSION
        let frame3Alpha = 0;
        if (tl.phase === SCENE_PHASES.SNAP && tl.snapProgress > 0.55) {
          frame3Alpha = (tl.snapProgress - 0.55) / 0.45;
        } else if (
          tl.phase === SCENE_PHASES.EXPLOSION ||
          tl.phase === SCENE_PHASES.REVEAL_DASHBOARD ||
          tl.phase === SCENE_PHASES.DONE
        ) {
          frame3Alpha = 1;
        }
        if (frame3Alpha > 0.01 && imgSnap) {
          ctx.globalAlpha = frame3Alpha;
          ctx.drawImage(imgSnap, drawX, drawY, drawW, drawH);
        }
        ctx.restore();

        // Soft top/bottom feathered blend when portrait-letterboxed on narrow phones
        if (drawH < h) {
          const feather = Math.min(90, drawH * 0.16);
          const topGrad = ctx.createLinearGradient(0, drawY, 0, drawY + feather);
          topGrad.addColorStop(0, '#050507');
          topGrad.addColorStop(1, 'rgba(5, 5, 7, 0)');
          ctx.fillStyle = topGrad;
          ctx.fillRect(0, drawY - 2, w, feather + 2);

          const botGrad = ctx.createLinearGradient(
            0,
            drawY + drawH - feather,
            0,
            drawY + drawH
          );
          botGrad.addColorStop(0, 'rgba(5, 5, 7, 0)');
          botGrad.addColorStop(1, '#050507');
          ctx.fillStyle = botGrad;
          ctx.fillRect(0, drawY + drawH - feather, w, feather + 2);
        }
      }

      // Switch to Additive HDR Glow for Energy, Sparks, Shockwave & 6-Color Cosmic Lightning
      ctx.globalCompositeOperation = 'lighter';

      // 2. Battlefield Drifting Embers (freeze into 0.10x bullet-time during SLOW_MO!)
      const { embers, needles } = particlesRef.current;
      for (let i = 0; i < embers.length; i += 1) {
        const e = embers[i];
        e.x += e.vx * simDt;
        e.y += e.vy * simDt;
        if (e.y < -0.05) {
          e.y = 1.05;
          e.x = (e.x + 0.37) % 1;
        }
        if (e.x < -0.05) e.x += 1.1;
        if (e.x > 1.05) e.x -= 1.1;

        const ex = e.x * w;
        const ey = e.y * h;
        const flicker = 0.45 + 0.55 * Math.sin(tl.simTime * 5 + e.phase);
        drawRadialGlow(
          ctx,
          ex,
          ey,
          e.size * (w / 1000 + 0.9) * 2.4,
          '#fff7ed',
          e.hue,
          0.42 * flicker
        );
      }

      const pinchPx = project(PINCH_POINT.x, PINCH_POINT.y);
      const gemPixels = GEMS.map((g) => ({ ...g, ...project(g.x, g.y) }));

      // 3. 6-Stone Sequential Cosmic Ignition & Plasma Arcs (CHARGING -> EXPLOSION)
      const stonePower =
        tl.phase === SCENE_PHASES.CHARGING
          ? tl.chargeProgress
          : tl.phase === SCENE_PHASES.SLOW_MO || tl.snapped
            ? 1
            : tl.revealProgress * 0.2;

      if (stonePower > 0.03) {
        const jitterFrame = Math.floor(tl.elapsed * (tl.phase === SCENE_PHASES.SLOW_MO ? 10 : 28));
        gemPixels.forEach((gem, idx) => {
          const gemUnlocked =
            tl.snapped || tl.phase === SCENE_PHASES.SLOW_MO
              ? 1
              : Math.max(0, Math.min(1, tl.chargeProgress * 6 - idx * 0.85));
          if (gemUnlocked <= 0.01) return;

          const pulse = 0.82 + 0.18 * Math.sin(tl.simTime * 9 + idx * 1.3);
          const gemRadius = drawW * (0.02 + gemUnlocked * 0.024) * pulse;
          drawRadialGlow(
            ctx,
            gem.x,
            gem.y,
            gemRadius,
            gem.core,
            gem.color,
            0.78 * gemUnlocked
          );

          // Crackling plasma arc feeding energy from each lit stone up into the pinched fingertips!
          if (
            (tl.phase === SCENE_PHASES.CHARGING || tl.phase === SCENE_PHASES.SLOW_MO) &&
            gemUnlocked > 0.45
          ) {
            drawJaggedLightning(
              ctx,
              gem.x,
              gem.y,
              pinchPx.x,
              pinchPx.y,
              gem.color,
              gem.core,
              Math.max(1.1, drawW * 0.0016 * gemUnlocked),
              jitterFrame * 31 + idx * 17,
              7
            );
          }
        });
      }

      // 4. Fingertip Energy Core & Bullet-Time Slow-Mo Singularity Implosion
      if (tl.phase === SCENE_PHASES.CHARGING || tl.phase === SCENE_PHASES.SLOW_MO) {
        const chargeAmt = tl.phase === SCENE_PHASES.SLOW_MO ? 1 : tl.chargeProgress;
        const coreR = drawW * (0.022 + chargeAmt * 0.055);
        drawRadialGlow(
          ctx,
          pinchPx.x,
          pinchPx.y,
          coreR,
          '#ffffff',
          '#fbbf24',
          0.75 * chargeAmt
        );

        // Anamorphic horizontal lens streak right across the pinching fingertips
        const streakW = drawW * (0.06 + chargeAmt * (tl.phase === SCENE_PHASES.SLOW_MO ? 0.24 : 0.14));
        const streakH = Math.max(2, drawH * 0.006);
        const streakGrad = ctx.createLinearGradient(
          pinchPx.x - streakW,
          pinchPx.y,
          pinchPx.x + streakW,
          pinchPx.y
        );
        streakGrad.addColorStop(0, 'rgba(255, 220, 130, 0)');
        streakGrad.addColorStop(0.5, `rgba(255, 250, 225, ${0.72 * chargeAmt})`);
        streakGrad.addColorStop(1, 'rgba(255, 220, 130, 0)');
        ctx.fillStyle = streakGrad;
        ctx.fillRect(pinchPx.x - streakW, pinchPx.y - streakH * 0.5, streakW * 2, streakH);

        // Contracting Bullet-Time Implosion Ring during SLOW_MO
        if (tl.phase === SCENE_PHASES.SLOW_MO) {
          const p = tl.slowMoProgress;
          const ringR = drawW * 0.16 * (1 - p * 0.86);
          ctx.save();
          ctx.strokeStyle = '#fef08a';
          ctx.shadowColor = '#f59e0b';
          ctx.shadowBlur = 22;
          ctx.lineWidth = Math.max(1.8, drawW * 0.0026);
          ctx.globalAlpha = Math.sin(p * Math.PI) * 0.92;
          ctx.beginPath();
          ctx.arc(pinchPx.x, pinchPx.y, Math.max(3, ringR), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 5. FRAME 02 EFFECT: The Snap Circular Shockwave Halo & Golden Spark Needles
      if (tl.snapped) {
        const haloP =
          tl.phase === SCENE_PHASES.SNAP
            ? tl.snapProgress * 0.58
            : Math.min(1, 0.58 + tl.explosionProgress * 0.55);

        if (haloP < 0.99) {
          const haloAlpha = Math.max(0, 1 - haloP);
          const haloRadius = drawW * (0.035 + haloP * 0.28);

          // Central blinding golden-white starburst at the snap point
          drawRadialGlow(
            ctx,
            pinchPx.x,
            pinchPx.y,
            drawW * (0.14 * (1 - haloP * 0.45)),
            '#ffffff',
            '#f59e0b',
            haloAlpha * 0.95
          );

          // Shimmering outer shockwave halo ring (matching FRAME 02: THE SNAP!)
          ctx.save();
          ctx.strokeStyle = '#fffbeb';
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 24;
          ctx.lineWidth = Math.max(2, drawW * 0.005 * haloAlpha);
          ctx.globalAlpha = haloAlpha * 0.82;
          ctx.beginPath();
          ctx.arc(pinchPx.x, pinchPx.y, haloRadius, 0, Math.PI * 2);
          ctx.stroke();

          // Feathered radial halo striations around the shockwave ring
          ctx.lineWidth = Math.max(1, drawW * 0.0014);
          ctx.globalAlpha = haloAlpha * 0.48;
          for (let k = 0; k < 48; k += 1) {
            const ang = (k / 48) * Math.PI * 2 + haloP * 0.15;
            const rIn = haloRadius * 0.9;
            const rOut = haloRadius * (1.06 + (k % 3) * 0.025);
            ctx.beginPath();
            ctx.moveTo(pinchPx.x + Math.cos(ang) * rIn, pinchPx.y + Math.sin(ang) * rIn);
            ctx.lineTo(pinchPx.x + Math.cos(ang) * rOut, pinchPx.y + Math.sin(ang) * rOut);
            ctx.stroke();
          }
          ctx.restore();

          // Sharp golden-white spark needles shooting out from the snapped fingers
          ctx.save();
          ctx.lineCap = 'round';
          for (let i = 0; i < needles.length; i += 1) {
            const nd = needles[i];
            const localP = Math.max(0, haloP - nd.delay);
            if (localP <= 0) continue;
            const dist = drawW * (0.015 + localP * 0.26 * nd.speed);
            const tail = Math.max(0, dist - drawW * nd.length * (1 - localP * 0.4));
            ctx.strokeStyle = i % 3 === 0 ? '#ffffff' : '#fde68a';
            ctx.shadowColor = '#f59e0b';
            ctx.shadowBlur = 10;
            ctx.lineWidth = nd.width * (w / 1280 + 0.5);
            ctx.globalAlpha = haloAlpha * 0.92;
            ctx.beginPath();
            ctx.moveTo(
              pinchPx.x + Math.cos(nd.angle) * tail,
              pinchPx.y + Math.sin(nd.angle) * tail
            );
            ctx.lineTo(
              pinchPx.x + Math.cos(nd.angle) * dist,
              pinchPx.y + Math.sin(nd.angle) * dist
            );
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 6. FRAME 03 EFFECT: Full-Screen 6-Color Cosmic Lightning Bolts & Laser Beams!
      if (
        (tl.phase === SCENE_PHASES.SNAP && tl.snapProgress > 0.45) ||
        tl.phase === SCENE_PHASES.EXPLOSION ||
        tl.phase === SCENE_PHASES.REVEAL_DASHBOARD
      ) {
        const rawReach =
          tl.phase === SCENE_PHASES.SNAP
            ? (tl.snapProgress - 0.45) / 0.55
            : Math.min(1, 0.85 + tl.explosionProgress * 0.35);
        const beamFade =
          tl.phase === SCENE_PHASES.REVEAL_DASHBOARD
            ? Math.max(0, 1 - tl.revealDashboardProgress * 1.15)
            : 1;
        const boltJitter = Math.floor(tl.elapsed * 26);

        gemPixels.forEach((gem, gIdx) => {
          // Intense glowing aura on each stone
          drawRadialGlow(
            ctx,
            gem.x,
            gem.y,
            drawW * 0.055 * beamFade,
            '#ffffff',
            gem.color,
            0.9 * beamFade
          );

          gem.angles.forEach((ang, aIdx) => {
            const reachLen = maxDim * (0.3 + rawReach * 0.95);
            const targetX = gem.x + Math.cos(ang) * reachLen;
            const targetY = gem.y + Math.sin(ang) * reachLen;

            // Soft volumetric laser beam (matching green/red/blue beams in Frame 03)
            drawVolumetricBeam(
              ctx,
              gem.x,
              gem.y,
              ang,
              reachLen,
              gem.color,
              gem.core,
              Math.max(4, drawW * 0.011),
              0.82 * beamFade
            );

            // Jagged high-voltage cosmic lightning bolt (matching purple/gold lightning in Frame 03)
            drawJaggedLightning(
              ctx,
              gem.x,
              gem.y,
              targetX,
              targetY,
              gem.color,
              gem.core,
              Math.max(2.2, drawW * 0.0036),
              boltJitter * 43 + gIdx * 19 + aIdx * 7,
              15
            );
          });
        });
      }

      // Dramatic Bullet-Time Edge Vignette Tightening during SLOW_MO
      if (tl.phase === SCENE_PHASES.SLOW_MO) {
        ctx.globalCompositeOperation = 'source-over';
        const vigGrad = ctx.createRadialGradient(
          pinchPx.x,
          pinchPx.y,
          minDim * 0.14,
          pinchPx.x,
          pinchPx.y,
          maxDim * 0.72
        );
        vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vigGrad.addColorStop(1, `rgba(2, 2, 5, ${0.52 * tl.slowMoProgress})`);
        ctx.fillStyle = vigGrad;
        ctx.fillRect(0, 0, w, h);
      }

      if (!tl.done) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [timelineRef, onAssetError]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="hero-snap-canvas"
      className="block h-full w-full"
    />
  );
}
