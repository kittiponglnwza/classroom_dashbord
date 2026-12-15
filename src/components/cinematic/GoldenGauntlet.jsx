import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENE_PHASES } from './SnapController';
import { createStylizedGauntlet, GAUNTLET_POSES } from './gauntletBuilder';

function lerpJoint(node, rotA, rotB, alpha, jitterX = 0, jitterY = 0) {
  if (!node || !rotA || !rotB) return;
  node.rotation.set(
    THREE.MathUtils.lerp(rotA[0], rotB[0], alpha) + jitterX,
    THREE.MathUtils.lerp(rotA[1], rotB[1], alpha) + jitterY,
    THREE.MathUtils.lerp(rotA[2], rotB[2], alpha)
  );
}

export default function GoldenGauntlet({ timelineRef, contactPosRef }) {
  const groupRef = useRef(null);
  const rigRef = useRef(null);
  const thumbVecRef = useRef(new THREE.Vector3());
  const middleVecRef = useRef(new THREE.Vector3());

  useEffect(() => {
    const holder = groupRef.current;
    const rig = createStylizedGauntlet();
    rigRef.current = rig;
    if (holder) {
      holder.add(rig.root);
    }
    return () => {
      if (holder) {
        holder.remove(rig.root);
      }
      rig.dispose();
      rigRef.current = null;
    };
  }, []);

  useFrame(() => {
    const rig = rigRef.current;
    if (!rig) return;

    const tl = timelineRef.current;
    const simT = tl.simTime;
    const wallT = tl.elapsed;

    // Subtle heroic breathing on the standing warrior
    if (groupRef.current) {
      const breath = Math.sin(simT * 2.0) * 0.015;
      groupRef.current.position.set(0, breath, 0);
    }

    const { nodes } = rig;
    let poseA;
    let poseB;
    let alpha;
    let tremor = 0;

    if (tl.phase === SCENE_PHASES.LOADING) {
      poseA = GAUNTLET_POSES.open;
      poseB = GAUNTLET_POSES.reveal;
      alpha = tl.loadingProgress * 0.4;
    } else if (tl.phase === SCENE_PHASES.REVEAL) {
      // Hero raises his right arm & gauntlet into snap stance
      poseA = GAUNTLET_POSES.open;
      poseB = GAUNTLET_POSES.reveal;
      alpha = 0.4 + tl.revealProgress * 0.6;
    } else if (tl.phase === SCENE_PHASES.CHARGING) {
      poseA = GAUNTLET_POSES.reveal;
      poseB = GAUNTLET_POSES.charge;
      alpha = tl.chargeProgress;
      tremor = Math.max(0, tl.chargeProgress - 0.55) * 0.022;
    } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
      // Bullet-time slow-mo: hero locks intense gaze while fingers press tightly in snap tension
      poseA = GAUNTLET_POSES.reveal;
      poseB = GAUNTLET_POSES.charge;
      alpha = 1.0 + tl.slowMoProgress * 0.025;
      tremor = 0.012 * (1 - tl.slowMoProgress * 0.5);
    } else {
      // SNAP, EXPLOSION, REVEAL_DASHBOARD -> genuine 3D finger snap + full arm/shoulder/head recoil!
      poseA = GAUNTLET_POSES.charge;
      poseB = GAUNTLET_POSES.snap;
      alpha = Math.min(1.06, tl.snapProgress);
    }

    const freq = tl.phase === SCENE_PHASES.SLOW_MO ? 14 : 48;
    const jx = tremor > 0 ? Math.sin(wallT * freq) * tremor : 0;
    const jy = tremor > 0 ? Math.cos(wallT * (freq + 5)) * tremor * 0.7 : 0;
    const headBreath = Math.sin(simT * 1.4) * 0.015;

    // Upper-body standing hero joints
    lerpJoint(nodes.torso, poseA.torsoRot, poseB.torsoRot, alpha);
    lerpJoint(nodes.head, poseA.headRot, poseB.headRot, alpha, headBreath, 0);
    lerpJoint(
      nodes.rightShoulder,
      poseA.rightShoulder,
      poseB.rightShoulder,
      alpha,
      jx * 0.25,
      0
    );
    lerpJoint(nodes.rightElbow, poseA.rightElbow, poseB.rightElbow, alpha, jx * 0.35, 0);
    lerpJoint(nodes.leftShoulder, poseA.leftShoulder, poseB.leftShoulder, alpha);

    // Gauntlet wrist & 5 articulated fingers
    lerpJoint(nodes.wrist, poseA.wrist, poseB.wrist, alpha);
    lerpJoint(nodes.thumbBase, poseA.thumbBase, poseB.thumbBase, alpha, jx, jy);
    lerpJoint(nodes.thumbProx, poseA.thumbProx, poseB.thumbProx, alpha, jx * 0.5);
    lerpJoint(nodes.thumbDist, poseA.thumbDist, poseB.thumbDist, alpha);
    lerpJoint(nodes.indexProx, poseA.indexProx, poseB.indexProx, alpha);
    lerpJoint(nodes.indexMid, poseA.indexMid, poseB.indexMid, alpha);
    lerpJoint(nodes.indexDist, poseA.indexDist, poseB.indexDist, alpha);
    lerpJoint(nodes.middleProx, poseA.middleProx, poseB.middleProx, alpha, -jx, jy);
    lerpJoint(nodes.middleMid, poseA.middleMid, poseB.middleMid, alpha, -jx * 0.6);
    lerpJoint(nodes.middleDist, poseA.middleDist, poseB.middleDist, alpha);
    lerpJoint(nodes.ringProx, poseA.ringProx, poseB.ringProx, alpha);
    lerpJoint(nodes.ringMid, poseA.ringMid, poseB.ringMid, alpha);
    lerpJoint(nodes.ringDist, poseA.ringDist, poseB.ringDist, alpha);
    lerpJoint(nodes.pinkyProx, poseA.pinkyProx, poseB.pinkyProx, alpha);
    lerpJoint(nodes.pinkyMid, poseA.pinkyMid, poseB.pinkyMid, alpha);
    lerpJoint(nodes.pinkyDist, poseA.pinkyDist, poseB.pinkyDist, alpha);

    // Ramp chest reactor, gauntlet conduits, and helmet visor glow
    let energyGlow;
    let visorGlow;
    if (tl.phase === SCENE_PHASES.LOADING) {
      energyGlow = 1.1;
      visorGlow = 2.4;
    } else if (tl.phase === SCENE_PHASES.REVEAL) {
      energyGlow = 1.1 + tl.revealProgress * 1.2;
      visorGlow = 2.4 + tl.revealProgress * 1.2;
    } else if (tl.phase === SCENE_PHASES.CHARGING) {
      energyGlow = 2.3 + tl.chargeProgress * 4.5;
      visorGlow = 3.6 + tl.chargeProgress * 3.8;
    } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
      energyGlow = 6.8 + tl.slowMoProgress * 2.8;
      visorGlow = 7.4 + tl.slowMoProgress * 3.5;
    } else if (tl.phase === SCENE_PHASES.SNAP) {
      energyGlow = 11.5 - tl.snapProgress * 3.5;
      visorGlow = 11.0 - tl.snapProgress * 2.5;
    } else {
      energyGlow = Math.max(2.0, 8.0 - tl.explosionProgress * 5.0);
      visorGlow = Math.max(3.2, 8.5 - tl.explosionProgress * 4.5);
    }
    rig.matEnergy.emissiveIntensity = energyGlow;
    if (rig.matVisor) {
      rig.matVisor.emissiveIntensity = visorGlow;
    }

    // Sequentially ignite the 6 faceted cosmic gems in sync with the 6 crystal chimes
    rig.gemMaterials.forEach((gMat, idx) => {
      let gemPower = 0.35;
      if (tl.phase === SCENE_PHASES.CHARGING) {
        const unlocked = THREE.MathUtils.clamp(tl.chargeProgress * 6 - idx * 0.85, 0, 1);
        gemPower = 0.35 + unlocked * 5.2;
      } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
        gemPower = 5.8 + tl.slowMoProgress * 2.4;
      } else if (tl.snapped) {
        gemPower = Math.max(1.6, 8.8 - tl.explosionProgress * 5.2);
      }
      gMat.emissiveIntensity = gemPower;
    });

    // Dynamically track the live midpoint between Thumb_Tip and Middle_Tip
    if (nodes.thumbTip && nodes.middleTip && contactPosRef?.current) {
      if (!tl.snapped) {
        nodes.thumbTip.getWorldPosition(thumbVecRef.current);
        nodes.middleTip.getWorldPosition(middleVecRef.current);
        contactPosRef.current
          .copy(thumbVecRef.current)
          .add(middleVecRef.current)
          .multiplyScalar(0.5);
      } else if (nodes.snapContact) {
        nodes.snapContact.getWorldPosition(thumbVecRef.current);
        contactPosRef.current.copy(thumbVecRef.current);
      }
    }
  });

  return <group ref={groupRef} />;
}
