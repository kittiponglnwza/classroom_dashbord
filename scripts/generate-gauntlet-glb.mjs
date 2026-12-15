import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, '../public/models/crimson-gold-gauntlet.glb');

// Polyfill FileReader for Node so GLTFExporter can serialize binary .glb output cleanly.
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class NodeFileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then(
        (buf) => {
          this.result = buf;
          if (typeof this.onloadend === 'function') this.onloadend({ target: this });
          if (typeof this.onload === 'function') this.onload({ target: this });
        },
        (err) => {
          this.error = err;
          if (typeof this.onerror === 'function') this.onerror(err);
        }
      );
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then(
        (buf) => {
          const base64 = Buffer.from(buf).toString('base64');
          this.result = `data:${blob.type || 'application/octet-stream'};base64,${base64}`;
          if (typeof this.onloadend === 'function') this.onloadend({ target: this });
          if (typeof this.onload === 'function') this.onload({ target: this });
        },
        (err) => {
          this.error = err;
          if (typeof this.onerror === 'function') this.onerror(err);
        }
      );
    }
  };
}

function createMaterials() {
  const matCrimson = new THREE.MeshPhysicalMaterial({
    name: 'mat_crimson',
    color: new THREE.Color(0x9b111e),
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });

  const matGold = new THREE.MeshPhysicalMaterial({
    name: 'mat_gold',
    color: new THREE.Color(0xeab949),
    metalness: 0.94,
    roughness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const matTitanium = new THREE.MeshStandardMaterial({
    name: 'mat_titanium',
    color: new THREE.Color(0x1a1e28),
    metalness: 0.85,
    roughness: 0.36,
  });

  const matEnergy = new THREE.MeshStandardMaterial({
    name: 'mat_energy',
    color: new THREE.Color(0xffdf85),
    emissive: new THREE.Color(0xffb32c),
    emissiveIntensity: 2.0,
    roughness: 0.2,
    metalness: 0.1,
  });

  return { matCrimson, matGold, matTitanium, matEnergy };
}

function createExtrudedPlate(points, depth, bevel = 0.03, material) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geom.translate(0, 0, -depth / 2);
  const mesh = new THREE.Mesh(geom, material);
  return mesh;
}

function buildServoJoint(radius, width, mats) {
  const group = new THREE.Group();
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16),
    mats.matTitanium
  );
  barrel.rotation.z = Math.PI / 2;
  group.add(barrel);

  const capGeom = new THREE.CylinderGeometry(radius * 1.12, radius * 1.12, width * 0.16, 16);
  const leftCap = new THREE.Mesh(capGeom, mats.matGold);
  leftCap.rotation.z = Math.PI / 2;
  leftCap.position.x = -width * 0.44;
  group.add(leftCap);

  const rightCap = new THREE.Mesh(capGeom, mats.matGold);
  rightCap.rotation.z = Math.PI / 2;
  rightCap.position.x = width * 0.44;
  group.add(rightCap);

  return group;
}

function buildPhalanxSegment(length, width, depth, options, mats) {
  const { isDistal = false, primaryMat = mats.matCrimson, trimMat = mats.matGold } = options;
  const group = new THREE.Group();

  // Inner mechanical frame
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.72, length * 0.9, depth * 0.68),
    mats.matTitanium
  );
  core.position.y = length * 0.5;
  group.add(core);

  // Dorsal sculpted armor shell (-Z side)
  const plateWidth = width * 0.96;
  const plateLen = length * (isDistal ? 0.88 : 0.82);
  const dorsal = new THREE.Mesh(
    new THREE.BoxGeometry(plateWidth, plateLen, depth * 0.46),
    primaryMat
  );
  dorsal.position.set(0, length * 0.52, -depth * 0.24);
  group.add(dorsal);

  // Gold beveled chamfer rails along finger edges
  const railGeom = new THREE.BoxGeometry(width * 0.16, plateLen * 0.94, depth * 0.56);
  const leftRail = new THREE.Mesh(railGeom, trimMat);
  leftRail.position.set(-plateWidth * 0.45, length * 0.52, -depth * 0.12);
  group.add(leftRail);

  const rightRail = new THREE.Mesh(railGeom, trimMat);
  rightRail.position.set(plateWidth * 0.45, length * 0.52, -depth * 0.12);
  group.add(rightRail);

  // Palmar tactile grip pad (+Z side)
  const palmPad = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.8, length * 0.66, depth * 0.34),
    isDistal ? trimMat : mats.matTitanium
  );
  palmPad.position.set(0, length * 0.52, depth * 0.25);
  group.add(palmPad);

  // Dorsal glowing energy seam
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.18, plateLen * 0.6, depth * 0.08),
    mats.matEnergy
  );
  seam.position.set(0, length * 0.52, -depth * 0.47);
  group.add(seam);

  if (isDistal) {
    // Tapered armored fingertip cap + glowing tip ring
    const tipCap = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.3, width * 0.46, length * 0.36, 12),
      trimMat
    );
    tipCap.position.set(0, length * 0.92, 0);
    group.add(tipCap);

    const tipHalo = new THREE.Mesh(
      new THREE.TorusGeometry(width * 0.36, 0.014, 10, 20),
      mats.matEnergy
    );
    tipHalo.rotation.x = Math.PI / 2;
    tipHalo.position.set(0, length * 0.78, 0);
    group.add(tipHalo);
  }

  return group;
}

function buildFinger(name, config, mats) {
  const {
    basePos,
    baseRot,
    lengths,
    widths,
    depths,
    useCrimsonProximal = true,
  } = config;

  const base = new THREE.Group();
  base.name = `${name}_Base`;
  base.position.set(...basePos);
  base.rotation.set(...baseRot);

  const knuckleServo = buildServoJoint(widths[0] * 0.46, widths[0] * 1.15, mats);
  base.add(knuckleServo);

  const proximal = new THREE.Group();
  proximal.name = `${name}_Proximal`;
  proximal.add(
    buildPhalanxSegment(
      lengths[0],
      widths[0],
      depths[0],
      { primaryMat: useCrimsonProximal ? mats.matCrimson : mats.matGold, trimMat: mats.matGold },
      mats
    )
  );
  base.add(proximal);

  let lastJoint = proximal;
  if (lengths.length === 3) {
    const middle = new THREE.Group();
    middle.name = `${name}_Middle`;
    middle.position.set(0, lengths[0], 0);
    middle.add(buildServoJoint(widths[1] * 0.42, widths[1] * 1.1, mats));
    middle.add(
      buildPhalanxSegment(
        lengths[1],
        widths[1],
        depths[1],
        { primaryMat: mats.matGold, trimMat: mats.matCrimson },
        mats
      )
    );
    proximal.add(middle);
    lastJoint = middle;
  }

  const distalIdx = lengths.length - 1;
  const distal = new THREE.Group();
  distal.name = `${name}_Distal`;
  distal.position.set(0, lengths[distalIdx - 1], 0);
  distal.add(buildServoJoint(widths[distalIdx] * 0.4, widths[distalIdx] * 1.05, mats));
  distal.add(
    buildPhalanxSegment(
      lengths[distalIdx],
      widths[distalIdx],
      depths[distalIdx],
      { isDistal: true, primaryMat: mats.matCrimson, trimMat: mats.matGold },
      mats
    )
  );
  lastJoint.add(distal);

  const tipMarker = new THREE.Object3D();
  tipMarker.name = `${name}_Tip`;
  tipMarker.position.set(0, lengths[distalIdx] * 1.02, depths[distalIdx] * 0.14);
  distal.add(tipMarker);

  return { base, proximal, middle: lengths.length === 3 ? lastJoint : null, distal, tipMarker };
}

function buildForearmCuff(mats) {
  const cuff = new THREE.Group();
  cuff.name = 'ForearmCuff';

  // Inner dark titanium sleeve
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.41, 0.52, 1.02, 12),
    mats.matTitanium
  );
  sleeve.position.y = -1.24;
  cuff.add(sleeve);

  // Outer crimson segmented forearm armor panels
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.86, 0.1),
      i % 2 === 0 ? mats.matCrimson : mats.matGold
    );
    const radius = 0.45;
    panel.position.set(Math.sin(angle) * radius, -1.25, Math.cos(angle) * radius);
    panel.rotation.y = angle;
    panel.rotation.x = 0.08;
    cuff.add(panel);
  }

  // Twin gold wrist collar rings
  [-0.82, -1.04, -1.62].forEach((yPos, idx) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.44 + idx * 0.04, 0.032, 12, 24),
      mats.matGold
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = yPos;
    cuff.add(ring);
  });

  // Radial & ulnar glowing energy vent strips
  [-0.46, 0.46].forEach((xPos) => {
    const vent = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.62, 0.09),
      mats.matEnergy
    );
    vent.position.set(xPos, -1.22, 0.08);
    cuff.add(vent);
  });

  return cuff;
}

function buildPalmAssembly(mats) {
  const palm = new THREE.Group();
  palm.name = 'PalmAssembly';

  // Sculpted beveled palm chassis
  const palmShapePoints = [
    [-0.42, -0.52],
    [0.44, -0.52],
    [0.52, -0.05],
    [0.44, 0.48],
    [0.12, 0.56],
    [-0.22, 0.54],
    [-0.48, 0.36],
    [-0.48, -0.15],
  ];

  // Inner titanium core chassis
  const chassis = createExtrudedPlate(palmShapePoints, 0.24, 0.03, mats.matTitanium);
  palm.add(chassis);

  // Dorsal crimson carapace (-Z)
  const dorsalShell = createExtrudedPlate(
    palmShapePoints.map(([x, y]) => [x * 0.94, y * 0.92]),
    0.1,
    0.04,
    mats.matCrimson
  );
  dorsalShell.position.z = -0.13;
  palm.add(dorsalShell);

  // Gold chevron dorsal armor ridge
  const chevron = createExtrudedPlate(
    [
      [-0.32, -0.18],
      [0.0, -0.34],
      [0.32, -0.18],
      [0.26, 0.24],
      [0.0, 0.12],
      [-0.26, 0.24],
    ],
    0.06,
    0.025,
    mats.matGold
  );
  chevron.position.z = -0.19;
  palm.add(chevron);

  // Ventral/Palmar crimson + gold armor plates (+Z)
  const palmarPlate = createExtrudedPlate(
    [
      [-0.36, -0.44],
      [0.36, -0.44],
      [0.42, 0.28],
      [0.18, 0.44],
      [-0.22, 0.42],
      [-0.4, 0.18],
    ],
    0.08,
    0.025,
    mats.matCrimson
  );
  palmarPlate.position.z = 0.13;
  palm.add(palmarPlate);

  // Gold thumb-heel armor bolster (+X, +Z)
  const thenarGuard = createExtrudedPlate(
    [
      [0.08, -0.42],
      [0.42, -0.38],
      [0.44, 0.06],
      [0.14, 0.04],
    ],
    0.12,
    0.03,
    mats.matGold
  );
  thenarGuard.position.set(0.04, -0.02, 0.17);
  palm.add(thenarGuard);

  // Recessed Palm Energy Core emitter (+Z)
  const coreHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.22, 0.07, 24),
    mats.matTitanium
  );
  coreHousing.rotation.x = Math.PI / 2;
  coreHousing.position.set(0.0, 0.02, 0.18);
  palm.add(coreHousing);

  const coreBezel = new THREE.Mesh(
    new THREE.TorusGeometry(0.165, 0.022, 12, 28),
    mats.matGold
  );
  coreBezel.position.set(0.0, 0.02, 0.22);
  palm.add(coreBezel);

  const coreEmitter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24),
    mats.matEnergy
  );
  coreEmitter.rotation.x = Math.PI / 2;
  coreEmitter.position.set(0.0, 0.02, 0.215);
  palm.add(coreEmitter);

  // Energy conduit channels from palm core toward thumb & middle knuckle
  const conduitMiddle = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.42, 0.03),
    mats.matEnergy
  );
  conduitMiddle.position.set(0.03, 0.26, 0.19);
  palm.add(conduitMiddle);

  const conduitThumb = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.03, 0.03),
    mats.matEnergy
  );
  conduitThumb.position.set(0.24, -0.08, 0.21);
  conduitThumb.rotation.z = -0.35;
  palm.add(conduitThumb);

  // Knuckle shield bar
  const knuckleBridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.14, 0.24),
    mats.matGold
  );
  knuckleBridge.position.set(-0.04, 0.49, -0.06);
  palm.add(knuckleBridge);

  return palm;
}

function applyPose(joints, pose) {
  const setRot = (obj, rot) => {
    if (!obj || !rot) return;
    obj.rotation.set(rot[0], rot[1], rot[2]);
  };
  setRot(joints.wrist, pose.wrist);
  setRot(joints.thumb.base, pose.thumbBase);
  setRot(joints.thumb.proximal, pose.thumbProx);
  setRot(joints.thumb.distal, pose.thumbDist);
  setRot(joints.index.proximal, pose.indexProx);
  setRot(joints.index.middle, pose.indexMid);
  setRot(joints.index.distal, pose.indexDist);
  setRot(joints.middle.proximal, pose.middleProx);
  setRot(joints.middle.middle, pose.middleMid);
  setRot(joints.middle.distal, pose.middleDist);
  setRot(joints.ring.proximal, pose.ringProx);
  setRot(joints.ring.middle, pose.ringMid);
  setRot(joints.ring.distal, pose.ringDist);
  setRot(joints.pinky.proximal, pose.pinkyProx);
  setRot(joints.pinky.middle, pose.pinkyMid);
  setRot(joints.pinky.distal, pose.pinkyDist);
}

// Tuned poses so Thumb_Tip and Middle_Tip meet cleanly in 3D space during the pinch/charge phase.
const POSES = {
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

function buildFingerSnapClip(joints) {
  const times = [0.0, 1.35, 1.62, 2.5];
  const poseSequence = [POSES.reveal, POSES.charge, POSES.snap, POSES.snap];
  const tracks = [];

  const trackedEntries = [
    [joints.wrist, 'wrist'],
    [joints.thumb.base, 'thumbBase'],
    [joints.thumb.proximal, 'thumbProx'],
    [joints.thumb.distal, 'thumbDist'],
    [joints.index.proximal, 'indexProx'],
    [joints.index.middle, 'indexMid'],
    [joints.index.distal, 'indexDist'],
    [joints.middle.proximal, 'middleProx'],
    [joints.middle.middle, 'middleMid'],
    [joints.middle.distal, 'middleDist'],
    [joints.ring.proximal, 'ringProx'],
    [joints.ring.middle, 'ringMid'],
    [joints.ring.distal, 'ringDist'],
    [joints.pinky.proximal, 'pinkyProx'],
    [joints.pinky.middle, 'pinkyMid'],
    [joints.pinky.distal, 'pinkyDist'],
  ];

  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();

  for (const [node, key] of trackedEntries) {
    if (!node) continue;
    const values = [];
    for (const pose of poseSequence) {
      const [rx, ry, rz] = pose[key];
      euler.set(rx, ry, rz, 'XYZ');
      quat.setFromEuler(euler);
      values.push(quat.x, quat.y, quat.z, quat.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, values));
  }

  return new THREE.AnimationClip('FingerSnap', 2.5, tracks);
}

function buildGauntletScene() {
  const mats = createMaterials();

  const root = new THREE.Group();
  root.name = 'GauntletRoot';

  const cuff = buildForearmCuff(mats);
  root.add(cuff);

  const wrist = new THREE.Group();
  wrist.name = 'WristJoint';
  wrist.position.set(0, -0.68, 0);
  root.add(wrist);

  const wristBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 16, 12),
    mats.matTitanium
  );
  wrist.add(wristBall);

  const palm = buildPalmAssembly(mats);
  palm.position.set(0, 0.52, 0);
  wrist.add(palm);

  const thumb = buildFinger(
    'Thumb',
    {
      basePos: [0.46, -0.14, 0.16],
      baseRot: POSES.reveal.thumbBase,
      lengths: [0.44, 0.36],
      widths: [0.22, 0.19],
      depths: [0.2, 0.17],
      useCrimsonProximal: false,
    },
    mats
  );
  palm.add(thumb.base);

  const index = buildFinger(
    'Index',
    {
      basePos: [0.3, 0.54, 0.02],
      baseRot: [0, 0, -0.06],
      lengths: [0.46, 0.34, 0.28],
      widths: [0.19, 0.17, 0.15],
      depths: [0.18, 0.16, 0.14],
    },
    mats
  );
  palm.add(index.base);

  const middle = buildFinger(
    'Middle',
    {
      basePos: [0.06, 0.56, 0.02],
      baseRot: [0, 0, 0.0],
      lengths: [0.52, 0.38, 0.3],
      widths: [0.2, 0.18, 0.16],
      depths: [0.19, 0.17, 0.15],
    },
    mats
  );
  palm.add(middle.base);

  const ring = buildFinger(
    'Ring',
    {
      basePos: [-0.18, 0.53, 0.02],
      baseRot: [0, 0, 0.04],
      lengths: [0.47, 0.34, 0.27],
      widths: [0.18, 0.16, 0.14],
      depths: [0.17, 0.15, 0.14],
    },
    mats
  );
  palm.add(ring.base);

  const pinky = buildFinger(
    'Pinky',
    {
      basePos: [-0.4, 0.45, 0.02],
      baseRot: [0, 0, 0.09],
      lengths: [0.38, 0.27, 0.23],
      widths: [0.16, 0.14, 0.13],
      depths: [0.16, 0.14, 0.13],
    },
    mats
  );
  palm.add(pinky.base);

  const joints = { wrist, thumb, index, middle, ring, pinky };

  // Compute exact SnapContactPoint in the charge pinch pose
  applyPose(joints, POSES.charge);
  root.updateMatrixWorld(true);
  const thumbTipWorld = new THREE.Vector3();
  const middleTipWorld = new THREE.Vector3();
  thumb.tipMarker.getWorldPosition(thumbTipWorld);
  middle.tipMarker.getWorldPosition(middleTipWorld);
  const pinchWorld = thumbTipWorld.clone().add(middleTipWorld).multiplyScalar(0.5);
  const pinchDist = thumbTipWorld.distanceTo(middleTipWorld);

  const snapContactPoint = new THREE.Object3D();
  snapContactPoint.name = 'SnapContactPoint';
  palm.worldToLocal(pinchWorld);
  snapContactPoint.position.copy(pinchWorld);
  palm.add(snapContactPoint);

  // Reset to initial reveal pose for default export state
  applyPose(joints, POSES.reveal);
  root.updateMatrixWorld(true);

  const clip = buildFingerSnapClip(joints);

  return { root, clip, pinchDist, thumbTipWorld, middleTipWorld };
}

async function main() {
  const { root, clip, pinchDist, thumbTipWorld, middleTipWorld } = buildGauntletScene();
  const exporter = new GLTFExporter();

  const glbBuffer = await new Promise((resolve, reject) => {
    exporter.parse(
      root,
      (result) => resolve(result),
      (err) => reject(err),
      { binary: true, animations: [clip] }
    );
  });

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  const bytes = Buffer.from(glbBuffer);
  fs.writeFileSync(OUTPUT_PATH, bytes);

  console.log(`Generated ${OUTPUT_PATH} (${(bytes.byteLength / 1024).toFixed(1)} KB)`);
  console.log(
    `Charge pinch check -> Thumb_Tip: (${thumbTipWorld.toArray().map((n) => n.toFixed(3)).join(', ')}) | ` +
    `Middle_Tip: (${middleTipWorld.toArray().map((n) => n.toFixed(3)).join(', ')}) | ` +
    `Distance: ${pinchDist.toFixed(3)}`
  );
}

main().catch((err) => {
  console.error('Failed to generate gauntlet GLB:', err);
  process.exitCode = 1;
});
