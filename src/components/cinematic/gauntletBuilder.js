import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinnedScene } from 'three/examples/jsm/utils/SkeletonUtils.js';

export const CRIMSON_HERO_GLB_URL = '/models/crimson-hero.glb';

export const COSMIC_GEM_COLORS = [
  { name: 'Power', hex: 0xc084fc, emissive: 0xa855f7 }, // Thumb knuckle
  { name: 'Space', hex: 0x38bdf8, emissive: 0x0ea5e9 }, // Index knuckle
  { name: 'Reality', hex: 0xfb7185, emissive: 0xe11d48 }, // Middle knuckle
  { name: 'Soul', hex: 0xfb923c, emissive: 0xea580c }, // Ring knuckle
  { name: 'Time', hex: 0x34d399, emissive: 0x10b981 }, // Pinky knuckle
  { name: 'Mind', hex: 0xfacc15, emissive: 0xf59e0b }, // Central dorsum
];

/**
 * Standing Mixamo bone poses (radians, XYZ Euler; ZYX on RightForeArm) calibrated so:
 * - Hero stands heroically angled right (`model.x = 0.24`, Head at `x ~ +0.25`) while raised
 *   Golden Gauntlet sits cleanly on the left (`Hand at x ~ -0.11`, >= 0.34m separation).
 * - Dorsal back of `RightHand` faces ~97% straight toward camera (`DorsumNormal.z ~ +0.97`)
 *   so ALL 6 glowing cosmic stones and golden knuckles are clearly visible!
 * - Thumb_Tip and Middle_Tip press pad-to-pad (< 0.02m) in `charge`, then snap apart cleanly.
 */
export const GAUNTLET_POSES = {
  open: {
    hips: [0.02, -0.2, 0.0],
    spine: [0.02, 0.03, 0.0],
    spine1: [0.02, 0.04, 0.0],
    spine2: [0.02, 0.05, -0.02],
    neck: [-0.04, 0.05, 0.0],
    head: [0.04, 0.08, 0.0],
    leftShoulder: [0.06, -0.14, -0.14],
    leftArm: [0.16, -0.12, -1.16],
    leftForeArm: [0.0, -0.44, 0.0],
    leftHand: [0.04, -0.06, -0.1],
    leftFingerCurl: 0.42,
    rightShoulder: [0.05, 0.04, 0.08],
    rightArm: [-0.68, -0.02, 0.94],
    rightForeArm: [-0.95, 1.24, 0.0],
    rightHand: [-0.82, -0.08, 0.12],
    thumb1: [-0.28, -0.34, -0.12],
    thumb2: [0.1, -0.2, -0.18],
    thumb3: [0.04, -0.12, -0.18],
    index1: [0.0, 0.02, 0.2],
    index2: [0.0, 0.0, 0.25],
    index3: [0.0, 0.0, 0.16],
    middle1: [0.0, 0.0, 0.24],
    middle2: [0.0, 0.0, 0.3],
    middle3: [0.0, 0.0, 0.2],
    ring1: [0.0, -0.02, 0.4],
    ring2: [0.0, 0.0, 0.54],
    ring3: [0.0, 0.0, 0.4],
    pinky1: [0.0, -0.04, 0.5],
    pinky2: [0.0, 0.0, 0.62],
    pinky3: [0.0, 0.0, 0.45],
  },
  reveal: {
    hips: [0.02, -0.22, 0.0],
    spine: [0.02, 0.04, 0.0],
    spine1: [0.02, 0.05, 0.0],
    spine2: [0.02, 0.06, -0.02],
    neck: [-0.04, 0.05, 0.0],
    head: [0.03, 0.06, 0.0],
    leftShoulder: [0.06, -0.16, -0.14],
    leftArm: [0.18, -0.14, -1.18],
    leftForeArm: [0.0, -0.48, 0.0],
    leftHand: [0.04, -0.06, -0.12],
    leftFingerCurl: 0.48,
    rightShoulder: [0.04, 0.04, 0.06],
    rightArm: [-0.9, -0.02, 0.88],
    rightForeArm: [-1.3, 1.64, 0.0],
    rightHand: [-1.1, -0.14, 0.2],
    thumb1: [-0.4, -0.46, -0.14],
    thumb2: [0.14, -0.22, -0.18],
    thumb3: [0.04, -0.16, -0.18],
    index1: [0.0, 0.03, 0.14],
    index2: [0.0, 0.0, 0.2],
    index3: [0.0, 0.0, 0.14],
    middle1: [0.0, 0.0, 0.28],
    middle2: [0.0, 0.0, 0.5],
    middle3: [0.0, 0.0, 0.34],
    ring1: [0.0, -0.03, 0.68],
    ring2: [0.0, 0.0, 0.88],
    ring3: [0.0, 0.0, 0.64],
    pinky1: [0.0, -0.05, 0.78],
    pinky2: [0.0, 0.0, 0.96],
    pinky3: [0.0, 0.0, 0.72],
  },
  charge: {
    hips: [0.02, -0.22, 0.0],
    spine: [0.02, 0.04, 0.0],
    spine1: [0.02, 0.06, 0.0],
    spine2: [0.02, 0.08, -0.02],
    neck: [-0.04, 0.06, 0.0],
    head: [0.02, 0.05, -0.01],
    leftShoulder: [0.06, -0.16, -0.14],
    leftArm: [0.18, -0.16, -1.2],
    leftForeArm: [0.0, -0.52, 0.0],
    leftHand: [0.06, -0.06, -0.15],
    leftFingerCurl: 0.58,
    rightShoulder: [0.04, 0.04, 0.06],
    rightArm: [-0.96, -0.02, 0.86],
    rightForeArm: [-1.35, 1.72, 0.0],
    rightHand: [-1.15, -0.15, 0.25],
    thumb1: [-0.65, -0.8, -0.15],
    thumb2: [0.15, -0.25, -0.2],
    thumb3: [0.05, -0.25, -0.2],
    index1: [0.0, 0.04, 0.1],
    index2: [0.0, 0.0, 0.16],
    index3: [0.0, 0.0, 0.1],
    middle1: [0.0, 0.0, 0.45],
    middle2: [0.0, 0.0, 1.05],
    middle3: [0.0, 0.0, 0.58],
    ring1: [0.0, -0.04, 1.04],
    ring2: [0.0, 0.0, 1.2],
    ring3: [0.0, 0.0, 0.86],
    pinky1: [0.0, -0.06, 1.12],
    pinky2: [0.0, 0.0, 1.26],
    pinky3: [0.0, 0.0, 0.92],
  },
  snap: {
    hips: [0.01, -0.2, 0.0],
    spine: [0.0, 0.03, 0.0],
    spine1: [0.01, 0.04, 0.0],
    spine2: [-0.02, 0.02, -0.03],
    neck: [-0.05, 0.04, 0.0],
    head: [-0.04, 0.03, 0.02],
    leftShoulder: [0.06, -0.16, -0.14],
    leftArm: [0.22, -0.18, -1.14],
    leftForeArm: [0.0, -0.58, 0.0],
    leftHand: [0.06, -0.06, -0.14],
    leftFingerCurl: 0.62,
    rightShoulder: [0.03, 0.02, 0.02],
    rightArm: [-1.02, -0.05, 0.78],
    rightForeArm: [-1.38, 1.56, 0.0],
    rightHand: [-1.22, -0.22, 0.12],
    thumb1: [-0.14, -0.18, -0.24],
    thumb2: [0.06, -0.12, -0.18],
    thumb3: [0.02, -0.05, -0.14],
    index1: [0.0, 0.05, 0.08],
    index2: [0.0, 0.0, 0.12],
    index3: [0.0, 0.0, 0.08],
    middle1: [0.0, 0.0, 1.38],
    middle2: [0.0, 0.0, 1.48],
    middle3: [0.0, 0.0, 1.15],
    ring1: [0.0, -0.04, 1.28],
    ring2: [0.0, 0.0, 1.38],
    ring3: [0.0, 0.0, 1.05],
    pinky1: [0.0, -0.06, 1.34],
    pinky2: [0.0, 0.0, 1.42],
    pinky3: [0.0, 0.0, 1.08],
  },
};

let cachedHeroPromise = null;

/**
 * Loads and caches the sculpted Crimson-Gold Hero GLB template once per session.
 */
export function loadCrimsonHeroTemplate(url = CRIMSON_HERO_GLB_URL) {
  if (!cachedHeroPromise) {
    const loader = new GLTFLoader();
    cachedHeroPromise = loader.loadAsync(url).catch((err) => {
      cachedHeroPromise = null;
      throw err;
    });
  }
  return cachedHeroPromise;
}

export function resetCrimsonHeroCache() {
  cachedHeroPromise = null;
}

function createArmorSurfaceMaterial() {
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.84,
    roughness: 0.24,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.28,
  });

  // Add crisp stylized Anime/Marvel-Rivals Fresnel rim outline highlight
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      float stylizedFresnel = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.4);
      gl_FragColor.rgb += mix(vec3(0.92, 0.16, 0.25), vec3(1.0, 0.82, 0.36), 0.52) * stylizedFresnel * 0.28;
      #include <dithering_fragment>
      `
    );
  };
  mat.customProgramCacheKey = () => 'crimson-gold-stylized-fresnel-v2';
  return mat;
}

function createJointsMaterial() {
  // Matte dark tactical carbon weave so inner neck & waist joints look sleek, not glossy plastic
  return new THREE.MeshStandardMaterial({
    color: 0x0e111a,
    metalness: 0.52,
    roughness: 0.58,
    envMapIntensity: 0.75,
  });
}

function attachHelmetVisor(headBone, disposables) {
  if (!headBone) return null;

  // Saturated Electric Arc-Cyan so eye slits stay vivid sky-blue instead of clipping to white
  const matVisor = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.5,
    roughness: 0.14,
    metalness: 0.15,
  });
  disposables.materials.push(matVisor);

  // Sleek tapered glowing eye lenses seated cleanly along faceplate brow contour
  const eyeGeo = new THREE.BoxGeometry(2.0, 0.44, 0.48);
  disposables.geometries.push(eyeGeo);

  const leftEye = new THREE.Mesh(eyeGeo, matVisor);
  leftEye.name = 'Helmet_Visor_Left';
  leftEye.position.set(1.88, 6.42, 13.78);
  leftEye.rotation.set(0.06, 0.27, 0.14);

  const rightEye = new THREE.Mesh(eyeGeo, matVisor);
  rightEye.name = 'Helmet_Visor_Right';
  rightEye.position.set(-1.88, 6.42, 13.78);
  rightEye.rotation.set(0.06, -0.27, -0.14);

  headBone.add(leftEye, rightEye);
  return matVisor;
}

function attachChestAndTorsoArmor(spine2Bone, spine1Bone, disposables) {
  const matArcCore = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.4,
    roughness: 0.14,
    metalness: 0.2,
  });
  disposables.materials.push(matArcCore);

  if (spine2Bone) {
    const chestGroup = new THREE.Group();
    chestGroup.name = 'Chest_Reactor_Group';
    // Measured Spine2 front sternum landmark: [0, 2.67, 13.18] in Armature cm units
    chestGroup.position.set(0, 3.6, 13.08);
    chestGroup.rotation.x = -0.14;

    const matGunmetalHousing = new THREE.MeshStandardMaterial({
      color: 0x181c28,
      metalness: 0.78,
      roughness: 0.34,
    });
    const matGoldTrim = new THREE.MeshStandardMaterial({
      color: 0xd99e26,
      metalness: 0.9,
      roughness: 0.22,
    });
    disposables.materials.push(matGunmetalHousing, matGoldTrim);

    const outerHousingGeo = new THREE.TorusGeometry(2.9, 0.46, 10, 24);
    const goldBezelGeo = new THREE.TorusGeometry(2.3, 0.24, 8, 24);
    const coreGeo = new THREE.CylinderGeometry(1.55, 1.55, 0.45, 20);
    disposables.geometries.push(outerHousingGeo, goldBezelGeo, coreGeo);

    const housing = new THREE.Mesh(outerHousingGeo, matGunmetalHousing);
    const goldBezel = new THREE.Mesh(goldBezelGeo, matGoldTrim);
    goldBezel.position.z = 0.18;

    const core = new THREE.Mesh(coreGeo, matArcCore);
    core.rotation.x = Math.PI / 2;
    core.position.z = 0.08;

    const chestLight = new THREE.PointLight(0x38bdf8, 0.6, 1.2, 2);
    chestLight.position.set(0, 0, 4.5);

    chestGroup.add(housing, goldBezel, core, chestLight);
    spine2Bone.add(chestGroup);
  }

  if (spine1Bone) {
    // Sleek segmented Crimson-Gold Abdominal Armor Guard covering mid-torso joint
    const matAbArmor = new THREE.MeshStandardMaterial({
      color: 0x680914,
      metalness: 0.84,
      roughness: 0.26,
    });
    const matAbTrim = new THREE.MeshStandardMaterial({
      color: 0xd49b24,
      metalness: 0.88,
      roughness: 0.22,
    });
    disposables.materials.push(matAbArmor, matAbTrim);

    const abPlateGeo = new THREE.CylinderGeometry(10.5, 8.8, 11.5, 12);
    const abBandGeo = new THREE.TorusGeometry(9.6, 0.45, 8, 16);
    disposables.geometries.push(abPlateGeo, abBandGeo);

    const abPlate = new THREE.Mesh(abPlateGeo, matAbArmor);
    abPlate.name = 'Torso_Abdominal_Armor';
    abPlate.position.set(0, 3.5, 1.2);
    abPlate.scale.set(1.05, 1.0, 0.68);

    const abBand = new THREE.Mesh(abBandGeo, matAbTrim);
    abBand.position.set(0, 4.5, 1.4);
    abBand.rotation.x = Math.PI / 2;
    abBand.scale.set(1.06, 0.72, 1.0);

    spine1Bone.add(abPlate, abBand);
  }

  return matArcCore;
}

function attachGauntletGemsAndConduits(rightHandBone, rightForeArmBone, disposables, matEnergy) {
  const gemMaterials = COSMIC_GEM_COLORS.map((gem) => {
    const mat = new THREE.MeshStandardMaterial({
      color: gem.hex,
      emissive: gem.emissive,
      emissiveIntensity: 0.75,
      metalness: 0.25,
      roughness: 0.14,
    });
    disposables.materials.push(mat);
    return mat;
  });

  const matBezel = new THREE.MeshStandardMaterial({
    color: 0xd89c24,
    metalness: 0.92,
    roughness: 0.2,
  });
  const matCrimsonCuff = new THREE.MeshStandardMaterial({
    color: 0x700a15,
    metalness: 0.85,
    roughness: 0.25,
  });
  disposables.materials.push(matBezel, matCrimsonCuff);

  if (rightHandBone) {
    const gemGeo = new THREE.OctahedronGeometry(0.84, 0);
    const bezelGeo = new THREE.CylinderGeometry(1.04, 1.14, 0.4, 8);
    disposables.geometries.push(gemGeo, bezelGeo);

    // Exact measured RightHand dorsum & knuckle landmarks (cm in Armature space)
    const mounts = [
      { pos: [-2.25, 2.38, 2.68], rot: [0.35, 0, 0.15], scale: 1.05 }, // 0 Power (Thumb)
      { pos: [-7.55, 1.9, 1.48], rot: [0, 0, 0.08], scale: 1.0 }, // 1 Space (Index)
      { pos: [-7.65, 2.08, 0.2], rot: [0, 0, 0.08], scale: 1.04 }, // 2 Reality (Middle)
      { pos: [-7.5, 2.14, -1.08], rot: [0, 0, 0.08], scale: 1.0 }, // 3 Soul (Ring)
      { pos: [-7.18, 1.88, -3.15], rot: [-0.15, 0, 0.1], scale: 0.94 }, // 4 Time (Pinky)
      { pos: [-4.1, 3.2, -0.45], rot: [0, 0, 0.08], scale: 1.48 }, // 5 Mind (Dorsum Center)
    ];

    mounts.forEach((mount, idx) => {
      const holder = new THREE.Group();
      holder.name = `Cosmic_Gem_${COSMIC_GEM_COLORS[idx].name}`;
      holder.position.set(mount.pos[0], mount.pos[1], mount.pos[2]);
      holder.rotation.set(mount.rot[0], mount.rot[1], mount.rot[2]);
      holder.scale.setScalar(mount.scale);

      const bezel = new THREE.Mesh(bezelGeo, matBezel);
      const stone = new THREE.Mesh(gemGeo, gemMaterials[idx]);
      stone.position.y = 0.34;
      stone.scale.set(1, 0.68, 1);

      holder.add(bezel, stone);
      rightHandBone.add(holder);
    });
  }

  if (rightForeArmBone) {
    // Sculpted Golden Gauntlet Cuff Rings + Dorsal Energy Conduit Veins
    const cuffGeo = new THREE.CylinderGeometry(4.7, 5.0, 2.4, 16);
    const cuffRimGeo = new THREE.CylinderGeometry(5.15, 5.15, 0.7, 16);
    const conduitGeo = new THREE.BoxGeometry(15.5, 0.42, 0.48);
    disposables.geometries.push(cuffGeo, cuffRimGeo, conduitGeo);

    const wristCuff = new THREE.Mesh(cuffGeo, matBezel);
    wristCuff.name = 'Gauntlet_Wrist_Cuff';
    wristCuff.position.set(-25.2, 0, 0);
    wristCuff.rotation.z = Math.PI / 2;

    const wristRim = new THREE.Mesh(cuffRimGeo, matCrimsonCuff);
    wristRim.position.set(-24.0, 0, 0);
    wristRim.rotation.z = Math.PI / 2;

    const guardCuff = new THREE.Mesh(cuffGeo, matCrimsonCuff);
    guardCuff.name = 'Gauntlet_Elbow_Cuff';
    guardCuff.position.set(-5.5, 0, 0);
    guardCuff.scale.set(1.06, 1.0, 1.06);
    guardCuff.rotation.z = Math.PI / 2;

    const guardRim = new THREE.Mesh(cuffRimGeo, matBezel);
    guardRim.position.set(-4.3, 0, 0);
    guardRim.scale.set(1.08, 1.0, 1.08);
    guardRim.rotation.z = Math.PI / 2;

    const veinA = new THREE.Mesh(conduitGeo, matEnergy);
    veinA.position.set(-14.5, 4.18, 1.15);
    veinA.rotation.y = 0.06;

    const veinB = new THREE.Mesh(conduitGeo, matEnergy);
    veinB.position.set(-14.5, 4.18, -1.15);
    veinB.rotation.y = -0.06;

    rightForeArmBone.add(wristCuff, wristRim, guardCuff, guardRim, veinA, veinB);
  }

  return gemMaterials;
}

function attachFingertipTrackers(nodes) {
  const thumbTip = new THREE.Object3D();
  thumbTip.name = 'Thumb_Tip';
  thumbTip.position.set(-0.6, -0.55, 0.0);
  if (nodes.thumb4) {
    nodes.thumb4.add(thumbTip);
  }

  const middleTip = new THREE.Object3D();
  middleTip.name = 'Middle_Tip';
  middleTip.position.set(-0.6, -0.45, 0.0);
  if (nodes.middle4) {
    nodes.middle4.add(middleTip);
  }

  const snapContact = new THREE.Object3D();
  snapContact.name = 'Snap_Contact_Point';
  snapContact.position.set(-10.9, -7.0, -0.4);
  if (nodes.rightHand) {
    nodes.rightHand.add(snapContact);
  }

  return { thumbTip, middleTip, snapContact };
}

/**
 * Instantiates a fresh, independently poseable Stylized Crimson-Gold Armored Hero rig
 * from a loaded GLTF scene, with Fresnel cel-metallic shaders, fierce cyan helmet visor,
 * arc chest reactor, abdominal plate, 6 dorsal cosmic gems, and exact fingertip pinch trackers.
 */
export function buildCrimsonHeroFromGLTF(gltfScene) {
  const root = new THREE.Group();
  root.name = 'GauntletRoot';

  const model = cloneSkinnedScene(gltfScene);
  model.name = 'CrimsonHeroModel';
  // Frame hero waist/mid-chest on the right & raised right golden gauntlet on the left
  model.position.set(0.24, -1.26, 0.0);
  root.add(model);

  const disposables = {
    materials: [],
    geometries: [],
  };

  const matArmor = createArmorSurfaceMaterial();
  const matJoints = createJointsMaterial();
  const matEnergy = new THREE.MeshStandardMaterial({
    color: 0xffdf88,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.18,
    metalness: 0.35,
  });
  disposables.materials.push(matArmor, matJoints, matEnergy);

  const rawBones = {};
  model.traverse((obj) => {
    if (obj.isSkinnedMesh) {
      obj.frustumCulled = false;
      if (obj.name === 'Beta_Surface') {
        obj.material = matArmor;
      } else {
        obj.material = matJoints;
      }
    } else if (obj.isBone) {
      rawBones[obj.name] = obj;
    }
  });

  const nodes = {
    armature: model.getObjectByName('Armature') || model,
    hips: rawBones.mixamorigHips || null,
    spine: rawBones.mixamorigSpine || null,
    spine1: rawBones.mixamorigSpine1 || null,
    spine2: rawBones.mixamorigSpine2 || null,
    neck: rawBones.mixamorigNeck || null,
    head: rawBones.mixamorigHead || null,
    leftShoulder: rawBones.mixamorigLeftShoulder || null,
    leftArm: rawBones.mixamorigLeftArm || null,
    leftForeArm: rawBones.mixamorigLeftForeArm || null,
    leftHand: rawBones.mixamorigLeftHand || null,
    leftFingers: [
      rawBones.mixamorigLeftHandIndex1,
      rawBones.mixamorigLeftHandIndex2,
      rawBones.mixamorigLeftHandIndex3,
      rawBones.mixamorigLeftHandMiddle1,
      rawBones.mixamorigLeftHandMiddle2,
      rawBones.mixamorigLeftHandMiddle3,
      rawBones.mixamorigLeftHandRing1,
      rawBones.mixamorigLeftHandRing2,
      rawBones.mixamorigLeftHandRing3,
      rawBones.mixamorigLeftHandPinky1,
      rawBones.mixamorigLeftHandPinky2,
      rawBones.mixamorigLeftHandPinky3,
    ].filter(Boolean),
    rightShoulder: rawBones.mixamorigRightShoulder || null,
    rightArm: rawBones.mixamorigRightArm || null,
    rightForeArm: rawBones.mixamorigRightForeArm || null,
    rightHand: rawBones.mixamorigRightHand || null,
    thumb1: rawBones.mixamorigRightHandThumb1 || null,
    thumb2: rawBones.mixamorigRightHandThumb2 || null,
    thumb3: rawBones.mixamorigRightHandThumb3 || null,
    thumb4: rawBones.mixamorigRightHandThumb4 || null,
    index1: rawBones.mixamorigRightHandIndex1 || null,
    index2: rawBones.mixamorigRightHandIndex2 || null,
    index3: rawBones.mixamorigRightHandIndex3 || null,
    middle1: rawBones.mixamorigRightHandMiddle1 || null,
    middle2: rawBones.mixamorigRightHandMiddle2 || null,
    middle3: rawBones.mixamorigRightHandMiddle3 || null,
    middle4: rawBones.mixamorigRightHandMiddle4 || null,
    ring1: rawBones.mixamorigRightHandRing1 || null,
    ring2: rawBones.mixamorigRightHandRing2 || null,
    ring3: rawBones.mixamorigRightHandRing3 || null,
    pinky1: rawBones.mixamorigRightHandPinky1 || null,
    pinky2: rawBones.mixamorigRightHandPinky2 || null,
    pinky3: rawBones.mixamorigRightHandPinky3 || null,
  };

  if (nodes.rightForeArm) {
    // Use ZYX order so forearm roll (X) distributes cleanly AFTER elbow bend (Y)
    nodes.rightForeArm.rotation.order = 'ZYX';
  }

  const matVisor = attachHelmetVisor(nodes.head, disposables);
  const matArcCore = attachChestAndTorsoArmor(nodes.spine2, nodes.spine1, disposables);
  const gemMaterials = attachGauntletGemsAndConduits(
    nodes.rightHand,
    nodes.rightForeArm,
    disposables,
    matEnergy
  );
  const { thumbTip, middleTip, snapContact } = attachFingertipTrackers(nodes);

  nodes.thumbTip = thumbTip;
  nodes.middleTip = middleTip;
  nodes.snapContact = snapContact;

  // Apply initial reveal pose immediately so synchronous inspection sees valid posture
  applyHeroPose(nodes, GAUNTLET_POSES.open, GAUNTLET_POSES.reveal, 1, 0, 0, 0);
  root.updateMatrixWorld(true);

  const dispose = () => {
    disposables.geometries.forEach((g) => g.dispose());
    disposables.materials.forEach((m) => m.dispose());
  };

  return {
    root,
    nodes,
    matEnergy,
    matVisor,
    matArcCore,
    gemMaterials,
    dispose,
  };
}

function setLerpedRot(node, rotA, rotB, alpha, jitterX = 0, jitterY = 0) {
  if (!node || !rotA || !rotB) return;
  node.rotation.set(
    THREE.MathUtils.lerp(rotA[0], rotB[0], alpha) + jitterX,
    THREE.MathUtils.lerp(rotA[1], rotB[1], alpha) + jitterY,
    THREE.MathUtils.lerp(rotA[2], rotB[2], alpha)
  );
}

/**
 * Smoothly blends all 35+ active upper-body and right-hand Mixamo joints between two poses.
 */
export function applyHeroPose(
  nodes,
  poseA,
  poseB,
  alpha,
  jx = 0,
  jy = 0,
  headBreath = 0
) {
  setLerpedRot(nodes.hips, poseA.hips, poseB.hips, alpha);
  setLerpedRot(nodes.spine, poseA.spine, poseB.spine, alpha);
  setLerpedRot(nodes.spine1, poseA.spine1, poseB.spine1, alpha);
  setLerpedRot(nodes.spine2, poseA.spine2, poseB.spine2, alpha);
  setLerpedRot(nodes.neck, poseA.neck, poseB.neck, alpha);
  setLerpedRot(nodes.head, poseA.head, poseB.head, alpha, headBreath, 0);

  setLerpedRot(nodes.leftShoulder, poseA.leftShoulder, poseB.leftShoulder, alpha);
  setLerpedRot(nodes.leftArm, poseA.leftArm, poseB.leftArm, alpha);
  setLerpedRot(nodes.leftForeArm, poseA.leftForeArm, poseB.leftForeArm, alpha);
  setLerpedRot(nodes.leftHand, poseA.leftHand, poseB.leftHand, alpha);
  const leftCurl = THREE.MathUtils.lerp(poseA.leftFingerCurl, poseB.leftFingerCurl, alpha);
  for (let i = 0; i < nodes.leftFingers.length; i += 1) {
    nodes.leftFingers[i].rotation.set(0, 0, -leftCurl);
  }

  setLerpedRot(nodes.rightShoulder, poseA.rightShoulder, poseB.rightShoulder, alpha, jx * 0.2, 0);
  setLerpedRot(nodes.rightArm, poseA.rightArm, poseB.rightArm, alpha, jx * 0.25, 0);
  setLerpedRot(nodes.rightForeArm, poseA.rightForeArm, poseB.rightForeArm, alpha, jx * 0.3, 0);
  setLerpedRot(nodes.rightHand, poseA.rightHand, poseB.rightHand, alpha);

  setLerpedRot(nodes.thumb1, poseA.thumb1, poseB.thumb1, alpha, jx, jy);
  setLerpedRot(nodes.thumb2, poseA.thumb2, poseB.thumb2, alpha, jx * 0.6, jy * 0.5);
  setLerpedRot(nodes.thumb3, poseA.thumb3, poseB.thumb3, alpha);

  setLerpedRot(nodes.index1, poseA.index1, poseB.index1, alpha);
  setLerpedRot(nodes.index2, poseA.index2, poseB.index2, alpha);
  setLerpedRot(nodes.index3, poseA.index3, poseB.index3, alpha);

  setLerpedRot(nodes.middle1, poseA.middle1, poseB.middle1, alpha, -jx, jy);
  setLerpedRot(nodes.middle2, poseA.middle2, poseB.middle2, alpha, -jx * 0.6, 0);
  setLerpedRot(nodes.middle3, poseA.middle3, poseB.middle3, alpha);

  setLerpedRot(nodes.ring1, poseA.ring1, poseB.ring1, alpha);
  setLerpedRot(nodes.ring2, poseA.ring2, poseB.ring2, alpha);
  setLerpedRot(nodes.ring3, poseA.ring3, poseB.ring3, alpha);

  setLerpedRot(nodes.pinky1, poseA.pinky1, poseB.pinky1, alpha);
  setLerpedRot(nodes.pinky2, poseA.pinky2, poseB.pinky2, alpha);
  setLerpedRot(nodes.pinky3, poseA.pinky3, poseB.pinky3, alpha);
}
