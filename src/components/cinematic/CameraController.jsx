import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENE_PHASES } from './SnapController';

/**
 * Cinema camera framing BOTH the standing 3D Armored Hero (torso + glowing visor helmet on right)
 * AND his raised Crimson-Gold Gauntlet (on left), pushing in dramatically during Bullet-Time Slow-Mo
 * and recoiling on the Finger Snap!
 */
export default function CameraController({ timelineRef, contactPosRef }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const targetPosRef = useRef(new THREE.Vector3(0.1, 0.18, 4.9));
  const lookAtTargetRef = useRef(new THREE.Vector3(0.06, 0.2, -0.05));
  const desiredPosRef = useRef(new THREE.Vector3());
  const desiredLookRef = useRef(new THREE.Vector3());

  useFrame(() => {
    const tl = timelineRef.current;
    const contact = contactPosRef.current;
    const simT = tl.simTime;
    const wallT = tl.elapsed;

    // Auto-pullback on portrait/square screens so BOTH the standing hero & raised gauntlet fit together!
    const aspect = size.width / Math.max(1, size.height);
    const aspectPullback = aspect < 1.35 ? (1.35 - aspect) * 2.1 : 0;

    const driftX = Math.sin(simT * 1.1) * 0.022;
    const driftY = Math.cos(simT * 0.9) * 0.016;

    // Hero midpoint between raised Gauntlet (~ -0.55, 0.55) and Hero Helmet/Chest (~ +0.62, 0.35)
    const heroMidX = 0.06;
    const heroMidY = 0.24;

    if (tl.phase === SCENE_PHASES.LOADING) {
      desiredPosRef.current.set(0.14, 0.16, 5.15 + aspectPullback);
      desiredLookRef.current.set(heroMidX, 0.16, -0.1);
    } else if (tl.phase === SCENE_PHASES.REVEAL) {
      // Heroic medium-shot reveal as he raises his right arm & gauntlet
      const p = tl.revealProgress;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.14, 0.06, p) + driftX,
        THREE.MathUtils.lerp(0.16, 0.32, p) + driftY,
        THREE.MathUtils.lerp(5.15, 4.15, p) + aspectPullback
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(heroMidX, 0.02, p),
        THREE.MathUtils.lerp(0.16, heroMidY + 0.08, p),
        THREE.MathUtils.lerp(-0.1, 0.05, p)
      );
    } else if (tl.phase === SCENE_PHASES.CHARGING) {
      // Medium close-up framing BOTH his glowing visor helmet & his charging 6-gem gauntlet
      const p = tl.chargeProgress;
      const tensionShake = Math.max(0, p - 0.7) * 0.018;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.06, -0.04, p) + driftX + Math.sin(wallT * 38) * tensionShake,
        THREE.MathUtils.lerp(0.32, 0.42, p) + driftY + Math.cos(wallT * 43) * tensionShake,
        THREE.MathUtils.lerp(4.15, 3.55, p) + aspectPullback * 0.9
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(0.02, -0.08, p),
        THREE.MathUtils.lerp(heroMidY + 0.08, 0.42, p),
        0.12
      );
    } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
      // Bullet-Time Slow-Motion Push-In: locks on his pinching fingers on left + glowing helmet eyes on right!
      const p = tl.slowMoProgress;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(-0.04, -0.16, p),
        THREE.MathUtils.lerp(0.42, 0.52, p),
        THREE.MathUtils.lerp(3.55, 2.75, p) + aspectPullback * 0.8
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(-0.08, contact.x * 0.45, p),
        THREE.MathUtils.lerp(0.42, 0.54, p),
        THREE.MathUtils.lerp(0.12, contact.z * 0.55, p)
      );
    } else if (tl.phase === SCENE_PHASES.SNAP) {
      // Crisp snap recoil shake!
      const p = tl.snapProgress;
      const decay = 1 - Math.min(1, p);
      const shakeX = Math.sin(wallT * 76) * 0.095 * decay;
      const shakeY = Math.cos(wallT * 84) * 0.08 * decay;
      desiredPosRef.current.set(
        -0.14 + shakeX + p * 0.14,
        0.5 + shakeY - p * 0.06,
        2.82 + p * 0.65 + aspectPullback * 0.85
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(contact.x * 0.45, -0.02, p),
        0.48,
        0.18
      );
    } else {
      // EXPLOSION & REVEAL_DASHBOARD: epic pullback framing the full standing hero amidst the cosmic burst!
      const p = tl.explosionProgress;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.0, 0.12, p),
        THREE.MathUtils.lerp(0.44, 0.34, p),
        THREE.MathUtils.lerp(3.47, 4.65, p) + aspectPullback
      );
      desiredLookRef.current.set(0.02, 0.32, 0.05);
    }

    const lerpSpeed = tl.phase === SCENE_PHASES.SLOW_MO ? 0.22 : 0.16;
    targetPosRef.current.lerp(desiredPosRef.current, lerpSpeed);
    lookAtTargetRef.current.lerp(desiredLookRef.current, 0.2);

    camera.position.copy(targetPosRef.current);
    camera.lookAt(lookAtTargetRef.current);
  });

  return null;
}
