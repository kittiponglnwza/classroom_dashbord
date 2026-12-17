import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENE_PHASES } from './SnapController';

/**
 * Cinema camera framing mid-chest/arc reactor up through the glowing cyan visor helmet (right)
 * AND the raised 6-stone Golden Gauntlet (left), pushing in smoothly during 0.10x Bullet-Time
 * and recoiling cleanly on the Finger Snap without exposing the lower waist hinge.
 */
export default function CameraController({ timelineRef, contactPosRef }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const targetPosRef = useRef(new THREE.Vector3(0.04, 0.27, 1.85));
  const lookAtTargetRef = useRef(new THREE.Vector3(0.03, 0.28, 0.14));
  const desiredPosRef = useRef(new THREE.Vector3());
  const desiredLookRef = useRef(new THREE.Vector3());

  useFrame(() => {
    const tl = timelineRef.current;
    const contact = contactPosRef.current;
    const simT = tl.simTime;
    const wallT = tl.elapsed;

    // Auto-pullback on portrait/tablet viewports so BOTH hero helmet and gauntlet stay uncropped
    const aspect = size.width / Math.max(1, size.height);
    const aspectPullback = aspect < 1.35 ? (1.35 - aspect) * 1.1 : 0;

    const driftX = Math.sin(simT * 1.1) * 0.011;
    const driftY = Math.cos(simT * 0.9) * 0.008;

    if (tl.phase === SCENE_PHASES.LOADING) {
      desiredPosRef.current.set(0.04, 0.27, 1.85 + aspectPullback);
      desiredLookRef.current.set(0.03, 0.28, 0.14);
    } else if (tl.phase === SCENE_PHASES.REVEAL) {
      // Mid-chest-up reveal as hero raises his 6-stone Golden Gauntlet
      const p = tl.revealProgress;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.04, 0.02, p) + driftX,
        THREE.MathUtils.lerp(0.27, 0.3, p) + driftY,
        THREE.MathUtils.lerp(1.85, 1.48, p) + aspectPullback
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(0.03, 0.01, p),
        THREE.MathUtils.lerp(0.28, 0.3, p),
        THREE.MathUtils.lerp(0.14, 0.16, p)
      );
    } else if (tl.phase === SCENE_PHASES.CHARGING) {
      // Tight two-shot framing glowing cyan eyes + arc chest core + 6 igniting cosmic stones
      const p = tl.chargeProgress;
      const tensionShake = Math.max(0, p - 0.72) * 0.01;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.02, 0.0, p) + driftX + Math.sin(wallT * 38) * tensionShake,
        THREE.MathUtils.lerp(0.3, 0.32, p) + driftY + Math.cos(wallT * 43) * tensionShake,
        THREE.MathUtils.lerp(1.48, 1.22, p) + aspectPullback * 0.9
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(0.01, 0.0, p),
        THREE.MathUtils.lerp(0.3, 0.31, p),
        0.18
      );
    } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
      // 0.10x Bullet-Time Slow-Motion Push-In onto pinching fingers & cyan helmet eyes
      const p = tl.slowMoProgress;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.0, -0.04, p),
        THREE.MathUtils.lerp(0.32, 0.35, p),
        THREE.MathUtils.lerp(1.22, 0.98, p) + aspectPullback * 0.8
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(0.0, contact.x * 0.45 + 0.03, p),
        THREE.MathUtils.lerp(0.31, 0.34, p),
        THREE.MathUtils.lerp(0.18, contact.z * 0.55, p)
      );
    } else if (tl.phase === SCENE_PHASES.SNAP) {
      // Crisp impact recoil shake
      const p = tl.snapProgress;
      const decay = 1 - Math.min(1, p);
      const shakeX = Math.sin(wallT * 76) * 0.048 * decay;
      const shakeY = Math.cos(wallT * 84) * 0.042 * decay;
      desiredPosRef.current.set(
        -0.04 + shakeX + p * 0.06,
        0.34 + shakeY - p * 0.03,
        1.02 + p * 0.28 + aspectPullback * 0.85
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(contact.x * 0.45 + 0.03, 0.02, p),
        0.31,
        0.16
      );
    } else {
      // EXPLOSION & REVEAL_DASHBOARD: epic pullback framing hero amidst cosmic burst
      const p = tl.explosionProgress;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.02, 0.04, p),
        THREE.MathUtils.lerp(0.31, 0.28, p),
        THREE.MathUtils.lerp(1.3, 1.68, p) + aspectPullback
      );
      desiredLookRef.current.set(0.03, 0.29, 0.14);
    }

    const lerpSpeed = tl.phase === SCENE_PHASES.SLOW_MO ? 0.22 : 0.16;
    targetPosRef.current.lerp(desiredPosRef.current, lerpSpeed);
    lookAtTargetRef.current.lerp(desiredLookRef.current, 0.2);

    camera.position.copy(targetPosRef.current);
    camera.lookAt(lookAtTargetRef.current);
  });

  return null;
}
