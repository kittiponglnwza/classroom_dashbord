import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENE_PHASES } from './SnapController';

const COSMIC_COLORS = [
  [1.0, 0.85, 0.38], // Sovereign Gold
  [0.75, 0.52, 0.99], // Power Violet
  [0.22, 0.74, 0.97], // Space Cyan
  [0.98, 0.44, 0.52], // Reality Crimson
  [0.98, 0.57, 0.24], // Soul Amber
  [0.2, 0.83, 0.6], // Time Emerald
];

function createSeededRandom(initialSeed) {
  let state = initialSeed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 253, 240, 1)');
    grad.addColorStop(0.28, 'rgba(255, 214, 102, 0.92)');
    grad.addColorStop(0.65, 'rgba(234, 155, 38, 0.32)');
    grad.addColorStop(1, 'rgba(234, 155, 38, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createNebulaBackdropTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(190, 28, 56, 0.52)');
    grad.addColorStop(0.42, 'rgba(128, 42, 168, 0.26)');
    grad.addColorStop(0.75, 'rgba(234, 185, 73, 0.1)');
    grad.addColorStop(1, 'rgba(7, 7, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export default function EnergyEffects({ timelineRef, contactPosRef, isMobile = false }) {
  const dustCount = isMobile ? 75 : 180;
  const chargeCount = isMobile ? 48 : 110;
  const burstCount = isMobile ? 140 : 320;

  const dustPointsRef = useRef(null);
  const chargePointsRef = useRef(null);
  const burstPointsRef = useRef(null);
  const coreMeshRef = useRef(null);
  const auraSpriteRef = useRef(null);
  const nebulaSpriteRef = useRef(null);
  const ringARef = useRef(null);
  const ringBRef = useRef(null);
  const slowMoRingRef = useRef(null);
  const shockwaveARef = useRef(null);
  const shockwaveBRef = useRef(null);
  const tipLightRef = useRef(null);

  const glowTexture = useMemo(() => createGlowTexture(), []);
  const nebulaTexture = useMemo(() => createNebulaBackdropTexture(), []);

  const dustMeta = useMemo(() => {
    const rand = createSeededRandom(1337);
    const positions = new Float32Array(dustCount * 3);
    const speeds = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 2.8;
      positions[i * 3 + 1] = (rand() - 0.35) * 2.2;
      positions[i * 3 + 2] = (rand() - 0.3) * 1.8;
      speeds[i] = 0.09 + rand() * 0.18;
    }
    return { positions, speeds };
  }, [dustCount]);

  const chargeMeta = useMemo(() => {
    const rand = createSeededRandom(4242);
    const positions = new Float32Array(chargeCount * 3);
    const colors = new Float32Array(chargeCount * 3);
    const angles = new Float32Array(chargeCount);
    const radii = new Float32Array(chargeCount);
    const offsets = new Float32Array(chargeCount);
    for (let i = 0; i < chargeCount; i += 1) {
      angles[i] = rand() * Math.PI * 2;
      radii[i] = 0.08 + rand() * 0.42;
      offsets[i] = (rand() - 0.5) * 0.26;
      const col = COSMIC_COLORS[i % COSMIC_COLORS.length];
      colors[i * 3] = col[0];
      colors[i * 3 + 1] = col[1];
      colors[i * 3 + 2] = col[2];
    }
    return { positions, colors, angles, radii, offsets };
  }, [chargeCount]);

  const burstMeta = useMemo(() => {
    const rand = createSeededRandom(9001);
    const positions = new Float32Array(burstCount * 3);
    const colors = new Float32Array(burstCount * 3);
    const velocities = new Float32Array(burstCount * 3);
    for (let i = 0; i < burstCount; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const speed = 1.9 + rand() * 3.8;
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      velocities[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * speed;
      velocities[i * 3 + 2] = Math.abs(Math.cos(phi)) * speed * 0.75 + 0.4;
      const col = i % 3 === 0 ? COSMIC_COLORS[0] : COSMIC_COLORS[i % COSMIC_COLORS.length];
      colors[i * 3] = col[0];
      colors[i * 3 + 1] = col[1];
      colors[i * 3 + 2] = col[2];
    }
    return { positions, colors, velocities };
  }, [burstCount]);

  const metaRef = useRef({
    dustSpeeds: dustMeta.speeds,
    chargeAngles: chargeMeta.angles,
    chargeRadii: chargeMeta.radii,
    chargeOffsets: chargeMeta.offsets,
    burstVelocities: burstMeta.velocities,
  });

  useEffect(() => {
    metaRef.current = {
      dustSpeeds: dustMeta.speeds,
      chargeAngles: chargeMeta.angles,
      chargeRadii: chargeMeta.radii,
      chargeOffsets: chargeMeta.offsets,
      burstVelocities: burstMeta.velocities,
    };
  }, [dustMeta, chargeMeta, burstMeta]);

  useEffect(() => {
    return () => {
      glowTexture.dispose();
      nebulaTexture.dispose();
    };
  }, [glowTexture, nebulaTexture]);

  useFrame((_, delta) => {
    const tl = timelineRef.current;
    const contact = contactPosRef.current;
    const simT = tl.simTime;
    const scaledDelta = delta * tl.timeScale;
    const meta = metaRef.current;

    // 1. Ambient floating golden dust (visibly freezes into 0.10x bullet-time during SLOW_MO)
    if (dustPointsRef.current) {
      const dustPosAttr = dustPointsRef.current.geometry.getAttribute('position');
      const arr = dustPosAttr.array;
      for (let i = 0; i < dustCount; i += 1) {
        let y = arr[i * 3 + 1] + meta.dustSpeeds[i] * scaledDelta;
        if (y > 1.2) y = -0.9;
        arr[i * 3 + 1] = y;
        arr[i * 3] += Math.sin(simT * 0.9 + i) * 0.0005 * tl.timeScale;
      }
      dustPosAttr.needsUpdate = true;
      dustPointsRef.current.material.opacity =
        tl.phase === SCENE_PHASES.LOADING
          ? 0.28 + tl.loadingProgress * 0.38
          : tl.snapped
            ? Math.max(0.08, 0.65 - tl.explosionProgress * 0.5)
            : 0.65;
    }

    // 2. Fingertip Energy Core, Additive Glow Sprite & Swirling Rings
    const isChargingOrSlowMo =
      tl.phase === SCENE_PHASES.CHARGING || tl.phase === SCENE_PHASES.SLOW_MO;
    const chargeIntensity =
      tl.phase === SCENE_PHASES.CHARGING
        ? tl.chargeProgress
        : tl.phase === SCENE_PHASES.SLOW_MO
          ? 1
          : tl.phase === SCENE_PHASES.SNAP
            ? 1 - tl.snapProgress * 0.75
            : 0;

    if (nebulaSpriteRef.current) {
      nebulaSpriteRef.current.material.opacity = tl.snapped
        ? Math.max(0.18, 0.75 - tl.explosionProgress * 0.4)
        : 0.34 + chargeIntensity * 0.36;
    }

    if (coreMeshRef.current) {
      coreMeshRef.current.position.copy(contact);
      // Pinpoint spark (max ~1.6cm) so fingers & 6 stones remain crisp and unobstructed
      const coreScale =
        0.005 + chargeIntensity * 0.01 + Math.sin(simT * 24) * 0.0015 * chargeIntensity;
      coreMeshRef.current.scale.setScalar(coreScale);
      coreMeshRef.current.material.opacity = chargeIntensity * 0.8;
    }

    if (auraSpriteRef.current) {
      auraSpriteRef.current.position.copy(contact);
      const spriteScale = tl.snapped
        ? 0.45 + tl.snapProgress * 0.65 - tl.explosionProgress * 0.45
        : 0.05 + chargeIntensity * 0.22;
      auraSpriteRef.current.scale.setScalar(Math.max(0.03, spriteScale));
      auraSpriteRef.current.material.opacity = tl.snapped
        ? Math.max(0, (1 - tl.explosionProgress) * 0.88)
        : chargeIntensity * 0.38;
    }

    if (ringARef.current && ringBRef.current) {
      ringARef.current.position.copy(contact);
      ringBRef.current.position.copy(contact);
      ringARef.current.rotation.set(simT * 3.4, simT * 2.1, 0.4);
      ringBRef.current.rotation.set(-simT * 2.6, simT * 3.9, -0.5);
      const tighten = tl.phase === SCENE_PHASES.SLOW_MO ? 1 - tl.slowMoProgress * 0.45 : 1;
      const ringScale = (0.038 + chargeIntensity * 0.068) * tighten;
      ringARef.current.scale.setScalar(ringScale);
      ringBRef.current.scale.setScalar(ringScale * 0.78);
      ringARef.current.material.opacity = chargeIntensity * 0.52;
      ringBRef.current.material.opacity = chargeIntensity * 0.46;
    }

    // Bullet-Time Contracting Singularity Ring during SLOW_MO
    if (slowMoRingRef.current) {
      slowMoRingRef.current.position.copy(contact);
      if (tl.phase === SCENE_PHASES.SLOW_MO) {
        const p = tl.slowMoProgress;
        slowMoRingRef.current.scale.setScalar(Math.max(0.02, 0.38 * (1 - p * 0.9)));
        slowMoRingRef.current.material.opacity = Math.sin(p * Math.PI) * 0.95;
      } else {
        slowMoRingRef.current.material.opacity = 0;
      }
    }

    // Converging 6-color cosmic charge sparks
    if (chargePointsRef.current) {
      const chargeAttr = chargePointsRef.current.geometry.getAttribute('position');
      const arr = chargeAttr.array;
      if (chargeIntensity > 0.01 && isChargingOrSlowMo) {
        const pullIn =
          tl.phase === SCENE_PHASES.SLOW_MO
            ? 0.18 * (1 - tl.slowMoProgress * 0.8)
            : 1.0 - chargeIntensity * 0.76;
        for (let i = 0; i < chargeCount; i += 1) {
          const angle = meta.chargeAngles[i] + simT * (2.6 + chargeIntensity * 4.8);
          const radius = meta.chargeRadii[i] * pullIn;
          arr[i * 3] = contact.x + Math.cos(angle) * radius;
          arr[i * 3 + 1] =
            contact.y +
            Math.sin(angle * 0.8) * radius * 0.7 +
            meta.chargeOffsets[i] * pullIn;
          arr[i * 3 + 2] = contact.z + Math.sin(angle) * radius;
        }
        chargeAttr.needsUpdate = true;
      }
      chargePointsRef.current.material.opacity = isChargingOrSlowMo ? chargeIntensity * 0.92 : 0;
    }

    // 3. Dynamic Fingertip Point Light
    if (tipLightRef.current) {
      tipLightRef.current.position.copy(contact);
      let lightPower;
      if (tl.phase === SCENE_PHASES.LOADING) {
        lightPower = 0.6;
      } else if (tl.phase === SCENE_PHASES.REVEAL) {
        lightPower = 0.8 + tl.revealProgress * 2.0;
      } else if (tl.phase === SCENE_PHASES.CHARGING) {
        lightPower = 2.8 + tl.chargeProgress * 12.0;
      } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
        lightPower = 14.8 + tl.slowMoProgress * 8.0;
      } else if (tl.phase === SCENE_PHASES.SNAP) {
        lightPower = 38.0 * (1 - tl.snapProgress * 0.3);
      } else {
        lightPower = 26.0 * Math.max(0.05, 1 - tl.explosionProgress);
      }
      tipLightRef.current.intensity = lightPower;
    }

    // 4. Radial 3D Shockwave Rings & 6-Color Cosmic Explosion Burst
    const expP = tl.snapped ? Math.max(tl.snapProgress * 0.32, tl.explosionProgress) : 0;

    if (shockwaveARef.current && shockwaveBRef.current) {
      shockwaveARef.current.position.copy(contact);
      shockwaveBRef.current.position.copy(contact);
      if (tl.snapped && expP < 0.99) {
        shockwaveARef.current.scale.setScalar(0.05 + expP * 3.1);
        shockwaveBRef.current.scale.setScalar(0.03 + Math.max(0, expP - 0.08) * 2.5);
        shockwaveARef.current.material.opacity = Math.max(0, (1 - expP) * 0.95);
        shockwaveBRef.current.material.opacity = Math.max(0, (1 - expP) * 0.78);
      } else {
        shockwaveARef.current.material.opacity = 0;
        shockwaveBRef.current.material.opacity = 0;
      }
    }

    if (burstPointsRef.current) {
      const burstAttr = burstPointsRef.current.geometry.getAttribute('position');
      const arr = burstAttr.array;
      if (tl.snapped) {
        const burstAge = tl.snapProgress * 0.14 + tl.explosionProgress * 0.85;
        for (let i = 0; i < burstCount; i += 1) {
          arr[i * 3] = contact.x + meta.burstVelocities[i * 3] * burstAge;
          arr[i * 3 + 1] = contact.y + meta.burstVelocities[i * 3 + 1] * burstAge;
          arr[i * 3 + 2] = contact.z + meta.burstVelocities[i * 3 + 2] * burstAge;
        }
        burstAttr.needsUpdate = true;
        burstPointsRef.current.material.opacity = Math.max(
          0,
          (1 - tl.explosionProgress * 0.82) * 0.96
        );
      } else {
        burstPointsRef.current.material.opacity = 0;
      }
    }
  });

  return (
    <group>
      <pointLight ref={tipLightRef} color="#ffd269" intensity={0.6} distance={6} decay={2} />

      {/* Atmospheric Deep Crimson-Violet Cosmic Nebula Backdrop */}
      <sprite ref={nebulaSpriteRef} position={[0.04, 0.22, -1.1]} scale={[3.4, 2.5, 1]}>
        <spriteMaterial
          map={nebulaTexture}
          transparent
          opacity={0.35}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>

      {/* Ambient Floating Golden Dust */}
      <points ref={dustPointsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dustMeta.positions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.032}
          map={glowTexture}
          color="#ffd56b"
          transparent
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>

      {/* Additive Stylized Bloom Sprite at Snap Contact Point */}
      <sprite ref={auraSpriteRef}>
        <spriteMaterial
          map={glowTexture}
          color="#ffe082"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>

      {/* Fingertip Energy Charge Spark & Sleek Translucent Filaments */}
      <mesh ref={coreMeshRef}>
        <sphereGeometry args={[1, 20, 20]} />
        <meshBasicMaterial
          color="#ffe89e"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={ringARef}>
        <torusGeometry args={[1, 0.009, 8, 56]} />
        <meshBasicMaterial
          color="#f59e0b"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={ringBRef}>
        <torusGeometry args={[1, 0.008, 8, 56]} />
        <meshBasicMaterial
          color="#a855f7"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Bullet-Time Slow-Motion Contracting Singularity Ring */}
      <mesh ref={slowMoRingRef}>
        <ringGeometry args={[0.92, 1.0, 56]} />
        <meshBasicMaterial
          color="#fff7d6"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Converging Multicolor Cosmic Charge Sparks */}
      <points ref={chargePointsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[chargeMeta.positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[chargeMeta.colors, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.045}
          map={glowTexture}
          vertexColors
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>

      {/* Radial Shockwave Rings */}
      <mesh ref={shockwaveARef}>
        <ringGeometry args={[0.88, 1.0, 56]} />
        <meshBasicMaterial
          color="#fff5cc"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={shockwaveBRef}>
        <ringGeometry args={[0.82, 0.95, 56]} />
        <meshBasicMaterial
          color="#c084fc"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* 6-Color Cosmic Explosion Burst Particles */}
      <points ref={burstPointsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[burstMeta.positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[burstMeta.colors, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.078}
          map={glowTexture}
          vertexColors
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
