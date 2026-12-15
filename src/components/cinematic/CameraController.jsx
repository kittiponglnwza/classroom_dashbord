import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENE_PHASES } from './SnapController';

/**
 * Extreme close-up macro camera controller locked onto the gauntlet's thumb & middle pinch point.
 */
export default function CameraController({ timelineRef, contactPosRef }) {
  const { camera } = useThree();
  const targetPosRef = useRef(new THREE.Vector3(0.45, 0.35, 3.6));
  const lookAtTargetRef = useRef(new THREE.Vector3(-0.06, -0.04, 0.45));
  const desiredPosRef = useRef(new THREE.Vector3());
  const desiredLookRef = useRef(new THREE.Vector3());

  useFrame((state) => {
    const tl = timelineRef.current;
    const contact = contactPosRef.current;
    const t = state.clock.getElapsedTime();

    // Gentle organic cinema drift
    const driftX = Math.sin(t * 1.1) * 0.022;
    const driftY = Math.cos(t * 0.9) * 0.016;

    if (tl.phase === SCENE_PHASES.LOADING) {
      desiredPosRef.current.set(0.65, -0.1, 4.35);
      desiredLookRef.current.set(0.0, -0.05, 0.3);
    } else if (tl.phase === SCENE_PHASES.REVEAL) {
      // Glide smoothly into extreme close-up focused on thumb + middle finger
      const p = tl.revealProgress;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.65, 0.38, p) + driftX,
        THREE.MathUtils.lerp(-0.1, 0.16, p) + driftY,
        THREE.MathUtils.lerp(4.35, 2.35, p)
      );
      desiredLookRef.current.set(
        THREE.MathUtils.lerp(0.0, contact.x - 0.02, p),
        THREE.MathUtils.lerp(-0.05, contact.y + 0.05, p),
        THREE.MathUtils.lerp(0.3, contact.z, p)
      );
    } else if (tl.phase === SCENE_PHASES.CHARGING) {
      // Macro push-in as golden energy condenses between fingertips
      const p = tl.chargeProgress;
      const tensionShake = Math.max(0, p - 0.72) * 0.018;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.38, 0.32, p) + driftX + Math.sin(t * 36) * tensionShake,
        THREE.MathUtils.lerp(0.16, 0.18, p) + driftY + Math.cos(t * 41) * tensionShake,
        THREE.MathUtils.lerp(2.35, 1.88, p)
      );
      desiredLookRef.current.set(contact.x - 0.01, contact.y + 0.02, contact.z);
    } else if (tl.phase === SCENE_PHASES.SNAP) {
      // Crisp impact shock recoil
      const p = tl.snapProgress;
      const decay = 1 - Math.min(1, p);
      const shakeX = Math.sin(t * 72) * 0.075 * decay;
      const shakeY = Math.cos(t * 81) * 0.065 * decay;
      desiredPosRef.current.set(0.34 + shakeX, 0.18 + shakeY, 2.02 + p * 0.18);
      desiredLookRef.current.set(contact.x, contact.y + 0.02, contact.z);
    } else {
      // Scene 05 & 06: Sweeping pull-back as shockwave & particles rush past camera
      const p = tl.explosionProgress;
      desiredPosRef.current.set(
        THREE.MathUtils.lerp(0.36, 0.55, p),
        THREE.MathUtils.lerp(0.18, 0.25, p),
        THREE.MathUtils.lerp(2.2, 3.15, p)
      );
      desiredLookRef.current.set(contact.x, contact.y, contact.z * 0.7);
    }

    targetPosRef.current.lerp(desiredPosRef.current, 0.14);
    lookAtTargetRef.current.lerp(desiredLookRef.current, 0.18);

    camera.position.copy(targetPosRef.current);
    camera.lookAt(lookAtTargetRef.current);
  });

  return null;
}
