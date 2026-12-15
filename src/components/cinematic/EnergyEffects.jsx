import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENE_PHASES } from './SnapController';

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
    grad.addColorStop(0, 'rgba(255, 252, 232, 1)');
    grad.addColorStop(0.28, 'rgba(255, 212, 102, 0.92)');
    grad.addColorStop(0.65, 'rgba(234, 155, 38, 0.32)');
    grad.addColorStop(1, 'rgba(234, 155, 38, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export default function EnergyEffects({ timelineRef, contactPosRef, isMobile = false }) {
  const dustCount = isMobile ? 70 : 170;
  const chargeCount = isMobile ? 40 : 90;
  const burstCount = isMobile ? 120 : 280;

  const dustPointsRef = useRef(null);
  const chargePointsRef = useRef(null);
  const burstPointsRef = useRef(null);
  const coreMeshRef = useRef(null);
  const ringARef = useRef(null);
  const ringBRef = useRef(null);
  const shockwaveARef = useRef(null);
  const shockwaveBRef = useRef(null);
  const tipLightRef = useRef(null);

  const glowTexture = useMemo(() => createGlowTexture(), []);

  const dustMeta = useMemo(() => {
    const rand = createSeededRandom(1337);
    const positions = new Float32Array(dustCount * 3);
    const speeds = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 4.4;
      positions[i * 3 + 1] = (rand() - 0.5) * 3.6;
      positions[i * 3 + 2] = (rand() - 0.3) * 3.2;
      speeds[i] = 0.12 + rand() * 0.25;
    }
    return { positions, speeds };
  }, [dustCount]);

  const chargeMeta = useMemo(() => {
    const rand = createSeededRandom(4242);
    const positions = new Float32Array(chargeCount * 3);
    const angles = new Float32Array(chargeCount);
    const radii = new Float32Array(chargeCount);
    const offsets = new Float32Array(chargeCount);
    for (let i = 0; i < chargeCount; i += 1) {
      angles[i] = rand() * Math.PI * 2;
      radii[i] = 0.18 + rand() * 0.62;
      offsets[i] = (rand() - 0.5) * 0.45;
    }
    return { positions, angles, radii, offsets };
  }, [chargeCount]);

  const burstMeta = useMemo(() => {
    const rand = createSeededRandom(9001);
    const positions = new Float32Array(burstCount * 3);
    const velocities = new Float32Array(burstCount * 3);
    for (let i = 0; i < burstCount; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const speed = 2.6 + rand() * 5.2;
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      velocities[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * speed;
      velocities[i * 3 + 2] = Math.abs(Math.cos(phi)) * speed * 0.85 + 0.6;
    }
    return { positions, velocities };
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
    };
  }, [glowTexture]);

  useFrame((state, delta) => {
    const tl = timelineRef.current;
    const contact = contactPosRef.current;
    const t = state.clock.getElapsedTime();
    const meta = metaRef.current;

    // 1. Ambient floating golden dust
    if (dustPointsRef.current) {
      const dustPosAttr = dustPointsRef.current.geometry.getAttribute('position');
      const arr = dustPosAttr.array;
      for (let i = 0; i < dustCount; i += 1) {
        let y = arr[i * 3 + 1] + meta.dustSpeeds[i] * delta;
        if (y > 1.8) y = -1.8;
        arr[i * 3 + 1] = y;
        arr[i * 3] += Math.sin(t * 0.9 + i) * 0.0008;
      }
      dustPosAttr.needsUpdate = true;
      dustPointsRef.current.material.opacity =
        tl.phase === SCENE_PHASES.LOADING
          ? 0.25 + tl.loadingProgress * 0.4
          : tl.snapped
            ? Math.max(0.08, 0.6 - tl.explosionProgress * 0.5)
            : 0.62;
    }

    // 2. Fingertip Energy Core & Swirling Rings (Scene 03)
    const isCharging = tl.phase === SCENE_PHASES.CHARGING;
    const chargeIntensity = isCharging
      ? tl.chargeProgress
      : tl.phase === SCENE_PHASES.SNAP
        ? 1 - tl.snapProgress
        : 0;

    if (coreMeshRef.current) {
      coreMeshRef.current.position.copy(contact);
      const coreScale =
        0.025 + chargeIntensity * 0.095 + Math.sin(t * 24) * 0.008 * chargeIntensity;
      coreMeshRef.current.scale.setScalar(coreScale);
      coreMeshRef.current.material.opacity = chargeIntensity * 0.92;
    }

    if (ringARef.current && ringBRef.current) {
      ringARef.current.position.copy(contact);
      ringBRef.current.position.copy(contact);
      ringARef.current.rotation.set(t * 3.4, t * 2.1, 0.4);
      ringBRef.current.rotation.set(-t * 2.6, t * 3.9, -0.5);
      const ringScale = 0.14 + chargeIntensity * 0.28;
      ringARef.current.scale.setScalar(ringScale);
      ringBRef.current.scale.setScalar(ringScale * 0.78);
      ringARef.current.material.opacity = chargeIntensity * 0.78;
      ringBRef.current.material.opacity = chargeIntensity * 0.65;
    }

    // Converging charge particles
    if (chargePointsRef.current) {
      const chargeAttr = chargePointsRef.current.geometry.getAttribute('position');
      const arr = chargeAttr.array;
      if (chargeIntensity > 0.01) {
        for (let i = 0; i < chargeCount; i += 1) {
          const angle = meta.chargeAngles[i] + t * (2.5 + chargeIntensity * 4.5);
          const radius = meta.chargeRadii[i] * (1.15 - chargeIntensity * 0.78);
          arr[i * 3] = contact.x + Math.cos(angle) * radius;
          arr[i * 3 + 1] =
            contact.y +
            Math.sin(angle * 0.8) * radius * 0.7 +
            meta.chargeOffsets[i] * (1 - chargeIntensity * 0.7);
          arr[i * 3 + 2] = contact.z + Math.sin(angle) * radius;
        }
        chargeAttr.needsUpdate = true;
      }
      chargePointsRef.current.material.opacity = chargeIntensity * 0.88;
    }

    // 3. Dynamic Fingertip Point Light
    if (tipLightRef.current) {
      tipLightRef.current.position.copy(contact);
      let lightPower = 0.4;
      if (tl.phase === SCENE_PHASES.REVEAL) {
        lightPower = 0.6 + tl.revealProgress * 2.2;
      } else if (tl.phase === SCENE_PHASES.CHARGING) {
        lightPower = 2.8 + tl.chargeProgress * 18.0;
      } else if (tl.phase === SCENE_PHASES.SNAP) {
        lightPower = 52.0 * (1 - tl.snapProgress * 0.35);
      } else if (tl.phase === SCENE_PHASES.EXPLOSION || tl.phase === SCENE_PHASES.REVEAL_DASHBOARD) {
        lightPower = 34.0 * Math.max(0.05, 1 - tl.explosionProgress);
      }
      tipLightRef.current.intensity = lightPower;
    }

    // 4. Radial 3D Shockwave Rings & Explosion Burst (Scenes 04 & 05)
    const expP = tl.snapped ? Math.max(tl.snapProgress * 0.25, tl.explosionProgress) : 0;

    if (shockwaveARef.current && shockwaveBRef.current) {
      shockwaveARef.current.position.copy(contact);
      shockwaveBRef.current.position.copy(contact);
      if (tl.snapped && expP < 0.99) {
        const scaleA = 0.08 + expP * 4.6;
        const scaleB = 0.05 + Math.max(0, expP - 0.08) * 3.8;
        shockwaveARef.current.scale.setScalar(scaleA);
        shockwaveBRef.current.scale.setScalar(scaleB);
        shockwaveARef.current.material.opacity = Math.max(0, (1 - expP) * 0.95);
        shockwaveBRef.current.material.opacity = Math.max(0, (1 - expP) * 0.72);
      } else {
        shockwaveARef.current.material.opacity = 0;
        shockwaveBRef.current.material.opacity = 0;
      }
    }

    if (burstPointsRef.current) {
      const burstAttr = burstPointsRef.current.geometry.getAttribute('position');
      const arr = burstAttr.array;
      if (tl.snapped) {
        const burstAge = tl.snapProgress * 0.14 + tl.explosionProgress * 0.92;
        for (let i = 0; i < burstCount; i += 1) {
          arr[i * 3] = contact.x + meta.burstVelocities[i * 3] * burstAge;
          arr[i * 3 + 1] = contact.y + meta.burstVelocities[i * 3 + 1] * burstAge;
          arr[i * 3 + 2] = contact.z + meta.burstVelocities[i * 3 + 2] * burstAge;
        }
        burstAttr.needsUpdate = true;
        burstPointsRef.current.material.opacity = Math.max(
          0,
          (1 - tl.explosionProgress * 0.85) * 0.96
        );
      } else {
        burstPointsRef.current.material.opacity = 0;
      }
    }
  });

  return (
    <group>
      <pointLight
        ref={tipLightRef}
        color="#ffd269"
        intensity={0.4}
        distance={7}
        decay={2}
      />

      {/* Ambient Floating Golden Dust */}
      <points ref={dustPointsRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[dustMeta.positions, 3]}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.048}
          map={glowTexture}
          color="#ffd56b"
          transparent
          opacity={0.5}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>

      {/* Fingertip Energy Charge Core & Halo Rings */}
      <mesh ref={coreMeshRef}>
        <sphereGeometry args={[1, 20, 20]} />
        <meshBasicMaterial
          color="#fff1b8"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={ringARef}>
        <torusGeometry args={[1, 0.032, 10, 48]} />
        <meshBasicMaterial
          color="#ffd25a"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={ringBRef}>
        <torusGeometry args={[1, 0.024, 10, 48]} />
        <meshBasicMaterial
          color="#ff9d2e"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <points ref={chargePointsRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[chargeMeta.positions, 3]}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.065}
          map={glowTexture}
          color="#ffe699"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>

      {/* Radial Shockwave Rings */}
      <mesh ref={shockwaveARef}>
        <ringGeometry args={[0.88, 1.0, 48]} />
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
        <ringGeometry args={[0.82, 0.95, 48]} />
        <meshBasicMaterial
          color="#ffbe3d"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Explosion Burst Particles */}
      <points ref={burstPointsRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[burstMeta.positions, 3]}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.11}
          map={glowTexture}
          color="#ffdf7e"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
