import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENE_PHASES } from './SnapController';
import {
  applyHeroPose,
  buildCrimsonHeroFromGLTF,
  GAUNTLET_POSES,
  loadCrimsonHeroTemplate,
} from './gauntletBuilder';

export default function GoldenGauntlet({
  timelineRef,
  contactPosRef,
  onAssetReady,
  onLoadError,
}) {
  const groupRef = useRef(null);
  const rigRef = useRef(null);
  const thumbVecRef = useRef(new THREE.Vector3());
  const middleVecRef = useRef(new THREE.Vector3());

  useEffect(() => {
    let active = true;
    const holder = groupRef.current;

    loadCrimsonHeroTemplate()
      .then((gltf) => {
        if (!active) return;
        const rig = buildCrimsonHeroFromGLTF(gltf.scene);
        rigRef.current = rig;
        if (holder) {
          holder.add(rig.root);
        }
        onAssetReady?.();
      })
      .catch(() => {
        if (!active) return;
        onLoadError?.();
      });

    return () => {
      active = false;
      const rig = rigRef.current;
      if (rig) {
        if (holder) {
          holder.remove(rig.root);
        }
        rig.dispose();
        rigRef.current = null;
      }
    };
  }, [onAssetReady, onLoadError]);

  useFrame(() => {
    const rig = rigRef.current;
    if (!rig) return;

    const tl = timelineRef.current;
    const simT = tl.simTime;
    const wallT = tl.elapsed;

    // Subtle heroic breathing on the standing sculpted warrior
    if (groupRef.current) {
      const breath = Math.sin(simT * 2.0) * 0.008;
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
      alpha = tl.loadingProgress * 0.35;
    } else if (tl.phase === SCENE_PHASES.REVEAL) {
      // Standing hero raises his right arm & golden gauntlet into snap stance
      poseA = GAUNTLET_POSES.open;
      poseB = GAUNTLET_POSES.reveal;
      alpha = 0.35 + tl.revealProgress * 0.65;
    } else if (tl.phase === SCENE_PHASES.CHARGING) {
      poseA = GAUNTLET_POSES.reveal;
      poseB = GAUNTLET_POSES.charge;
      alpha = tl.chargeProgress;
      tremor = Math.max(0, tl.chargeProgress - 0.55) * 0.018;
    } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
      // Bullet-time slow-mo: hero locks intense gaze while fingers press in pad-to-pad tension
      poseA = GAUNTLET_POSES.reveal;
      poseB = GAUNTLET_POSES.charge;
      alpha = 1.0 + tl.slowMoProgress * 0.02;
      tremor = 0.01 * (1 - tl.slowMoProgress * 0.5);
    } else {
      // SNAP, EXPLOSION, REVEAL_DASHBOARD -> whip middle finger + thumb flick + arm/head recoil
      poseA = GAUNTLET_POSES.charge;
      poseB = GAUNTLET_POSES.snap;
      alpha = Math.min(1.05, tl.snapProgress);
    }

    const freq = tl.phase === SCENE_PHASES.SLOW_MO ? 14 : 48;
    const jx = tremor > 0 ? Math.sin(wallT * freq) * tremor : 0;
    const jy = tremor > 0 ? Math.cos(wallT * (freq + 5)) * tremor * 0.7 : 0;
    const headBreath = Math.sin(simT * 1.4) * 0.012;

    applyHeroPose(nodes, poseA, poseB, alpha, jx, jy, headBreath);

    // Ramp forearm energy conduits, electric-cyan arc chest core, and cyan helmet visor
    let energyGlow;
    let arcCoreGlow;
    let visorGlow;
    if (tl.phase === SCENE_PHASES.LOADING) {
      energyGlow = 1.2;
      arcCoreGlow = 1.2;
      visorGlow = 1.4;
    } else if (tl.phase === SCENE_PHASES.REVEAL) {
      energyGlow = 1.2 + tl.revealProgress * 0.6;
      arcCoreGlow = 1.2 + tl.revealProgress * 0.4;
      visorGlow = 1.4 + tl.revealProgress * 0.5;
    } else if (tl.phase === SCENE_PHASES.CHARGING) {
      energyGlow = 1.8 + tl.chargeProgress * 0.9;
      arcCoreGlow = 1.6 + tl.chargeProgress * 0.6;
      visorGlow = 1.9 + tl.chargeProgress * 0.6;
    } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
      energyGlow = 2.7 + tl.slowMoProgress * 0.6;
      arcCoreGlow = 2.2 + tl.slowMoProgress * 0.4;
      visorGlow = 2.5 + tl.slowMoProgress * 0.5;
    } else if (tl.phase === SCENE_PHASES.SNAP) {
      energyGlow = 3.3 - tl.snapProgress * 0.7;
      arcCoreGlow = 2.6 - tl.snapProgress * 0.5;
      visorGlow = 3.0 - tl.snapProgress * 0.7;
    } else {
      energyGlow = Math.max(1.2, 2.6 - tl.explosionProgress * 1.2);
      arcCoreGlow = Math.max(1.2, 2.1 - tl.explosionProgress * 0.8);
      visorGlow = Math.max(1.4, 2.3 - tl.explosionProgress * 0.9);
    }
    rig.matEnergy.emissiveIntensity = energyGlow;
    if (rig.matArcCore) {
      rig.matArcCore.emissiveIntensity = arcCoreGlow;
    }
    if (rig.matVisor) {
      rig.matVisor.emissiveIntensity = visorGlow;
    }

    // Sequentially ignite the 6 faceted cosmic gems with rich saturated jewel luminescence
    rig.gemMaterials.forEach((gMat, idx) => {
      let gemPower = 0.35;
      if (tl.phase === SCENE_PHASES.CHARGING) {
        const unlocked = THREE.MathUtils.clamp(tl.chargeProgress * 6 - idx * 0.85, 0, 1);
        gemPower = 0.35 + unlocked * 2.15;
      } else if (tl.phase === SCENE_PHASES.SLOW_MO) {
        gemPower = 2.5 + tl.slowMoProgress * 0.7;
      } else if (tl.snapped) {
        gemPower = Math.max(0.9, 3.2 - tl.explosionProgress * 1.8);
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
