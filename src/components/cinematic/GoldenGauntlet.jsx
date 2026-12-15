import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SCENE_PHASES } from './SnapController';

const MODEL_PATH = '/models/crimson-gold-gauntlet.glb';

// Synchronized joint poses matching scripts/generate-gauntlet-glb.mjs
const POSES = {
  open: {
    wrist: [0.08, -0.26, 0.05],
    thumbBase: [0.3, 0.12, 0.08],
    thumbProx: [0.12, 0.0, 0.08],
    thumbDist: [0.12, 0.0, 0.08],
    indexProx: [0.16, 0.0, -0.05],
    indexMid: [0.22, 0.0, 0.0],
    indexDist: [0.15, 0.0, 0.0],
    middleProx: [0.2, 0.0, 0.0],
    middleMid: [0.28, 0.0, 0.0],
    middleDist: [0.18, 0.0, 0.0],
    ringProx: [0.95, 0.0, 0.0],
    ringMid: [1.1, 0.0, 0.0],
    ringDist: [0.78, 0.0, 0.0],
    pinkyProx: [1.05, 0.0, 0.0],
    pinkyMid: [1.18, 0.0, 0.0],
    pinkyDist: [0.82, 0.0, 0.0],
  },
  reveal: {
    wrist: [0.06, -0.24, 0.04],
    thumbBase: [0.38, 0.15, 0.16],
    thumbProx: [0.16, 0.0, 0.14],
    thumbDist: [0.18, 0.0, 0.12],
    indexProx: [0.2, 0.0, -0.05],
    indexMid: [0.28, 0.0, 0.0],
    indexDist: [0.18, 0.0, 0.0],
    middleProx: [0.28, 0.0, 0.0],
    middleMid: [0.38, 0.0, 0.0],
    middleDist: [0.24, 0.0, 0.0],
    ringProx: [1.05, 0.0, 0.0],
    ringMid: [1.22, 0.0, 0.0],
    ringDist: [0.85, 0.0, 0.0],
    pinkyProx: [1.15, 0.0, 0.0],
    pinkyMid: [1.28, 0.0, 0.0],
    pinkyDist: [0.9, 0.0, 0.0],
  },
  charge: {
    wrist: [0.04, -0.22, 0.02],
    thumbBase: [0.47, 0.22, 0.36],
    thumbProx: [0.22, 0.04, 0.14],
    thumbDist: [0.18, 0.02, 0.1],
    indexProx: [0.14, 0.0, -0.12],
    indexMid: [0.22, 0.0, 0.0],
    indexDist: [0.14, 0.0, 0.0],
    middleProx: [1.14, 0.0, -0.05],
    middleMid: [1.0, 0.0, 0.0],
    middleDist: [0.58, 0.0, 0.0],
    ringProx: [1.34, 0.0, 0.0],
    ringMid: [1.44, 0.0, 0.0],
    ringDist: [1.0, 0.0, 0.0],
    pinkyProx: [1.4, 0.0, 0.0],
    pinkyMid: [1.48, 0.0, 0.0],
    pinkyDist: [1.02, 0.0, 0.0],
  },
  snap: {
    wrist: [-0.14, -0.3, -0.05],
    thumbBase: [0.28, 0.08, -0.18],
    thumbProx: [0.1, 0.0, -0.05],
    thumbDist: [0.12, 0.0, -0.04],
    indexProx: [0.08, 0.0, -0.14],
    indexMid: [0.14, 0.0, 0.0],
    indexDist: [0.1, 0.0, 0.0],
    middleProx: [1.75, 0.0, 0.0],
    middleMid: [1.68, 0.0, 0.0],
    middleDist: [1.08, 0.0, 0.0],
    ringProx: [1.44, 0.0, 0.0],
    ringMid: [1.5, 0.0, 0.0],
    ringDist: [1.05, 0.0, 0.0],
    pinkyProx: [1.48, 0.0, 0.0],
    pinkyMid: [1.52, 0.0, 0.0],
    pinkyDist: [1.06, 0.0, 0.0],
  },
};

function lerpJoint(node, rotA, rotB, alpha, jitterX = 0, jitterY = 0) {
  if (!node || !rotA || !rotB) return;
  node.rotation.set(
    THREE.MathUtils.lerp(rotA[0], rotB[0], alpha) + jitterX,
    THREE.MathUtils.lerp(rotA[1], rotB[1], alpha) + jitterY,
    THREE.MathUtils.lerp(rotA[2], rotB[2], alpha)
  );
}

export default function GoldenGauntlet({ timelineRef, contactPosRef }) {
  const { scene, animations } = useGLTF(MODEL_PATH);
  const groupRef = useRef(null);
  const worldVecRef = useRef(new THREE.Vector3());

  const rig = useMemo(() => {
    const cloned = scene.clone(true);
    const clonedMaterials = [];
    const energyMaterials = [];
    const materialCloneMap = new Map();

    cloned.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((mat) => {
            if (!materialCloneMap.has(mat)) {
              const copy = mat.clone();
              materialCloneMap.set(mat, copy);
              clonedMaterials.push(copy);
              if (copy.name === 'mat_energy') energyMaterials.push(copy);
            }
            return materialCloneMap.get(mat);
          });
        } else {
          if (!materialCloneMap.has(obj.material)) {
            const copy = obj.material.clone();
            materialCloneMap.set(obj.material, copy);
            clonedMaterials.push(copy);
            if (copy.name === 'mat_energy') energyMaterials.push(copy);
          }
          obj.material = materialCloneMap.get(obj.material);
        }
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const nodes = {
      wrist: cloned.getObjectByName('WristJoint'),
      thumbBase: cloned.getObjectByName('Thumb_Base'),
      thumbProx: cloned.getObjectByName('Thumb_Proximal'),
      thumbDist: cloned.getObjectByName('Thumb_Distal'),
      indexProx: cloned.getObjectByName('Index_Proximal'),
      indexMid: cloned.getObjectByName('Index_Middle'),
      indexDist: cloned.getObjectByName('Index_Distal'),
      middleProx: cloned.getObjectByName('Middle_Proximal'),
      middleMid: cloned.getObjectByName('Middle_Middle'),
      middleDist: cloned.getObjectByName('Middle_Distal'),
      ringProx: cloned.getObjectByName('Ring_Proximal'),
      ringMid: cloned.getObjectByName('Ring_Middle'),
      ringDist: cloned.getObjectByName('Ring_Distal'),
      pinkyProx: cloned.getObjectByName('Pinky_Proximal'),
      pinkyMid: cloned.getObjectByName('Pinky_Middle'),
      pinkyDist: cloned.getObjectByName('Pinky_Distal'),
      snapContact: cloned.getObjectByName('SnapContactPoint'),
    };

    const hasProceduralRig = Boolean(nodes.thumbBase && nodes.middleProx);
    let mixer = null;
    let action = null;
    if (!hasProceduralRig && animations && animations.length > 0) {
      mixer = new THREE.AnimationMixer(cloned);
      action = mixer.clipAction(animations[0]);
      action.play();
      action.paused = true;
    }

    return {
      cloned,
      nodes,
      energyMaterials,
      clonedMaterials,
      hasProceduralRig,
      mixer,
      action,
    };
  }, [scene, animations]);

  useEffect(() => {
    return () => {
      if (rig.mixer) {
        rig.mixer.stopAllAction();
      }
      rig.clonedMaterials.forEach((mat) => mat.dispose());
    };
  }, [rig]);

  useFrame((state) => {
    const tl = timelineRef.current;
    const t = state.clock.getElapsedTime();

    if (groupRef.current) {
      // Dramatic angled hero presentation so thumb & middle pinch face the close-up camera
      const baseTiltY = -0.32;
      const baseTiltZ = 0.14;
      const idleFloat = Math.sin(t * 1.5) * 0.02;
      const snapKick = tl.snapProgress * (1 - tl.explosionProgress * 0.4) * 0.08;

      groupRef.current.rotation.set(
        -0.12 - snapKick,
        baseTiltY + Math.sin(t * 0.8) * 0.03,
        baseTiltZ
      );
      groupRef.current.position.set(0, -0.12 + idleFloat, 0);
    }

    if (rig.hasProceduralRig) {
      const { nodes } = rig;
      let poseA = POSES.open;
      let poseB = POSES.reveal;
      let alpha = 0;
      let tremor = 0;

      if (tl.phase === SCENE_PHASES.LOADING) {
        poseA = POSES.open;
        poseB = POSES.reveal;
        alpha = tl.loadingProgress * 0.35;
      } else if (tl.phase === SCENE_PHASES.REVEAL) {
        poseA = POSES.open;
        poseB = POSES.reveal;
        alpha = 0.35 + tl.revealProgress * 0.65;
      } else if (tl.phase === SCENE_PHASES.CHARGING) {
        poseA = POSES.reveal;
        poseB = POSES.charge;
        alpha = tl.chargeProgress;
        tremor = Math.max(0, tl.chargeProgress - 0.55) * 0.022;
      } else if (
        tl.phase === SCENE_PHASES.SNAP ||
        tl.phase === SCENE_PHASES.EXPLOSION ||
        tl.phase === SCENE_PHASES.REVEAL_DASHBOARD ||
        tl.phase === SCENE_PHASES.DONE
      ) {
        poseA = POSES.charge;
        poseB = POSES.snap;
        alpha = Math.min(1.08, tl.snapProgress);
      }

      const jx = tremor > 0 ? Math.sin(t * 48) * tremor : 0;
      const jy = tremor > 0 ? Math.cos(t * 53) * tremor * 0.7 : 0;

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
    } else if (rig.mixer && rig.action) {
      const clipDur = rig.action.getClip().duration || 2.5;
      const norm =
        tl.phase === SCENE_PHASES.CHARGING
          ? 0.54 * tl.chargeProgress
          : tl.snapped
            ? 0.54 + 0.46 * Math.min(1, tl.snapProgress)
            : 0.1 * tl.revealProgress;
      rig.mixer.setTime(norm * clipDur);
    }

    // Ramp energy seam glow dynamically with the timeline
    let targetEmissive = 0.8;
    if (tl.phase === SCENE_PHASES.REVEAL) {
      targetEmissive = 0.8 + tl.revealProgress * 1.1;
    } else if (tl.phase === SCENE_PHASES.CHARGING) {
      targetEmissive = 1.9 + tl.chargeProgress * 4.4;
    } else if (tl.phase === SCENE_PHASES.SNAP) {
      targetEmissive = 10.5 - tl.snapProgress * 3.5;
    } else if (tl.phase === SCENE_PHASES.EXPLOSION || tl.phase === SCENE_PHASES.REVEAL_DASHBOARD) {
      targetEmissive = 7.0 - tl.explosionProgress * 4.6;
    }

    rig.energyMaterials.forEach((mat) => {
      mat.emissiveIntensity = targetEmissive;
    });

    // Update world-space SnapContactPoint for CameraController & EnergyEffects
    if (rig.nodes.snapContact && contactPosRef?.current) {
      rig.nodes.snapContact.getWorldPosition(worldVecRef.current);
      contactPosRef.current.copy(worldVecRef.current);
    }
  });

  return (
    <group ref={groupRef}>
      <primitive object={rig.cloned} />
    </group>
  );
}
