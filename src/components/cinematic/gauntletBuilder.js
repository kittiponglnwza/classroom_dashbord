import * as THREE from 'three';

export const GEM_DEFS = [
  { name: 'power', hex: 0xc084fc, emissive: 0xa855f7, pos: [-0.39, 0.49, -0.17], scale: 0.058 },
  { name: 'space', hex: 0x38bdf8, emissive: 0x0ea5e9, pos: [-0.17, 0.53, -0.17], scale: 0.06 },
  { name: 'reality', hex: 0xfb7185, emissive: 0xf43f5e, pos: [0.06, 0.55, -0.17], scale: 0.062 },
  { name: 'soul', hex: 0xfb923c, emissive: 0xf97316, pos: [0.29, 0.52, -0.17], scale: 0.06 },
  { name: 'time', hex: 0x34d399, emissive: 0x10b981, pos: [0.43, -0.05, -0.06], scale: 0.06 },
  { name: 'mind', hex: 0xfacc15, emissive: 0xeab308, pos: [-0.03, 0.1, -0.23], scale: 0.098 },
];

// Full-body upper-torso + right-arm + articulated 5-finger snap poses
export const GAUNTLET_POSES = {
  open: {
    torsoRot: [0.03, -0.2, 0.0],
    headRot: [0.1, 0.14, -0.02],
    rightShoulder: [-0.36, 0.12, -0.4],
    rightElbow: [0.84, -0.18, 0.12],
    leftShoulder: [0.16, -0.1, 0.26],
    wrist: [0.08, -0.28, 0.05],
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
    torsoRot: [0.02, -0.24, 0.0],
    headRot: [0.05, 0.24, -0.03],
    rightShoulder: [-0.52, 0.16, -0.36],
    rightElbow: [0.98, -0.22, 0.12],
    leftShoulder: [0.14, -0.12, 0.28],
    wrist: [0.05, -0.22, 0.03],
    thumbBase: [0.42, 0.18, 0.26],
    thumbProx: [0.18, 0.02, 0.14],
    thumbDist: [0.18, 0.01, 0.11],
    indexProx: [0.17, 0.0, -0.08],
    indexMid: [0.24, 0.0, 0.0],
    indexDist: [0.16, 0.0, 0.0],
    middleProx: [0.72, 0.0, -0.03],
    middleMid: [0.68, 0.0, 0.0],
    middleDist: [0.4, 0.0, 0.0],
    ringProx: [1.2, 0.0, 0.0],
    ringMid: [1.34, 0.0, 0.0],
    ringDist: [0.92, 0.0, 0.0],
    pinkyProx: [1.28, 0.0, 0.0],
    pinkyMid: [1.38, 0.0, 0.0],
    pinkyDist: [0.96, 0.0, 0.0],
  },
  charge: {
    torsoRot: [0.0, -0.26, 0.01],
    headRot: [0.03, 0.22, -0.02],
    rightShoulder: [-0.56, 0.18, -0.34],
    rightElbow: [1.02, -0.24, 0.12],
    leftShoulder: [0.12, -0.14, 0.3],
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
    torsoRot: [-0.04, -0.2, -0.02],
    headRot: [-0.02, 0.12, 0.02],
    rightShoulder: [-0.48, 0.14, -0.4],
    rightElbow: [0.9, -0.16, 0.08],
    leftShoulder: [0.18, -0.16, 0.34],
    wrist: [-0.15, -0.32, -0.06],
    thumbBase: [0.26, 0.06, -0.22],
    thumbProx: [0.08, 0.0, -0.06],
    thumbDist: [0.1, 0.0, -0.05],
    indexProx: [0.08, 0.0, -0.14],
    indexMid: [0.14, 0.0, 0.0],
    indexDist: [0.1, 0.0, 0.0],
    middleProx: [1.78, 0.0, 0.0],
    middleMid: [1.7, 0.0, 0.0],
    middleDist: [1.1, 0.0, 0.0],
    ringProx: [1.44, 0.0, 0.0],
    ringMid: [1.5, 0.0, 0.0],
    ringDist: [1.05, 0.0, 0.0],
    pinkyProx: [1.48, 0.0, 0.0],
    pinkyMid: [1.52, 0.0, 0.0],
    pinkyDist: [1.06, 0.0, 0.0],
  },
};

/**
 * Builds a Stylized Cel-Shaded 3D Armored Hero (Helmet + Glowing Visor + Chest Reactor +
 * Pauldrons + Left Arm + Articulated Right Arm + 6-Gem Crimson-Gold Gauntlet) standing and
 * snapping his fingers. 100% original stylized cartoon-mech geometry, built in memory in 0ms.
 */
export function createStylizedGauntlet() {
  const geometries = [];
  const materials = [];

  const trackGeom = (g) => {
    geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    materials.push(m);
    return m;
  };

  const matCrimson = trackMat(
    new THREE.MeshPhysicalMaterial({
      name: 'mat_crimson',
      color: new THREE.Color(0xb31424),
      metalness: 0.76,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.14,
    })
  );

  const matGold = trackMat(
    new THREE.MeshPhysicalMaterial({
      name: 'mat_gold',
      color: new THREE.Color(0xf4c44e),
      metalness: 0.86,
      roughness: 0.2,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
    })
  );

  const matTitanium = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'mat_titanium',
      color: new THREE.Color(0x1b202e),
      metalness: 0.72,
      roughness: 0.38,
    })
  );

  const matEnergy = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'mat_energy',
      color: new THREE.Color(0xffe79e),
      emissive: new THREE.Color(0xffb429),
      emissiveIntensity: 1.8,
      roughness: 0.18,
      metalness: 0.1,
    })
  );

  const matVisor = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'mat_visor',
      color: new THREE.Color(0xe0f7ff),
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 3.2,
      roughness: 0.1,
      metalness: 0.1,
    })
  );

  const matInkOutline = trackMat(
    new THREE.MeshBasicMaterial({
      name: 'mat_ink_outline',
      color: new THREE.Color(0x08060c),
      side: THREE.BackSide,
    })
  );

  const gemMaterials = GEM_DEFS.map((gem) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        name: `mat_gem_${gem.name}`,
        color: new THREE.Color(gem.hex),
        emissive: new THREE.Color(gem.emissive),
        emissiveIntensity: 0.45,
        roughness: 0.12,
        metalness: 0.15,
      })
    )
  );

  const addCelMesh = (parent, geom, mat, outlineScale = 1.055) => {
    trackGeom(geom);
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geom, mat));
    if (outlineScale > 1.0) {
      const hull = new THREE.Mesh(geom, matInkOutline);
      hull.scale.setScalar(outlineScale);
      group.add(hull);
    }
    parent.add(group);
    return group;
  };

  const createBeveledPlate = (points, depth, bevel, mat, outlineScale = 1.045) => {
    const shape = new THREE.Shape();
    points.forEach(([x, y], idx) => {
      if (idx === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();

    const geom = trackGeom(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 3,
        curveSegments: 10,
      })
    );
    geom.translate(0, 0, -depth / 2);

    const holder = new THREE.Group();
    holder.add(new THREE.Mesh(geom, mat));
    if (outlineScale > 1.0) {
      const hull = new THREE.Mesh(geom, matInkOutline);
      hull.scale.set(outlineScale, outlineScale, outlineScale * 1.02);
      holder.add(hull);
    }
    return holder;
  };

  const buildServoJoint = (radius, width) => {
    const group = new THREE.Group();
    const barrel = addCelMesh(
      group,
      new THREE.CylinderGeometry(radius, radius, width, 16),
      matTitanium,
      1.05
    );
    barrel.rotation.z = Math.PI / 2;

    const capGeom = trackGeom(
      new THREE.CylinderGeometry(radius * 1.14, radius * 1.14, width * 0.18, 16)
    );
    [-width * 0.44, width * 0.44].forEach((xOffset) => {
      const cap = new THREE.Mesh(capGeom, matGold);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = xOffset;
      group.add(cap);
    });
    return group;
  };

  const buildPhalanxSegment = (length, width, depth, options) => {
    const { isDistal = false, primaryMat = matCrimson, trimMat = matGold } = options;
    const group = new THREE.Group();

    const capsuleRadius = Math.min(width, depth) * 0.38;
    const capsuleLen = Math.max(0.05, length - capsuleRadius * 1.3);
    const core = addCelMesh(
      group,
      new THREE.CapsuleGeometry(capsuleRadius, capsuleLen, 6, 14),
      matTitanium,
      1.05
    );
    core.position.y = length * 0.5;

    const pw = width * 0.5;
    const pl = length * (isDistal ? 0.44 : 0.41);
    const shield = createBeveledPlate(
      [
        [-pw * 0.78, -pl],
        [pw * 0.78, -pl],
        [pw, -pl * 0.25],
        [pw * 0.86, pl * 0.82],
        [0, pl],
        [-pw * 0.86, pl * 0.82],
        [-pw, -pl * 0.25],
      ],
      depth * 0.36,
      0.016,
      primaryMat,
      1.055
    );
    shield.position.set(0, length * 0.52, -depth * 0.22);
    group.add(shield);

    const band = addCelMesh(
      group,
      new THREE.CylinderGeometry(width * 0.48, width * 0.5, length * 0.22, 12),
      trimMat,
      1.05
    );
    band.scale.set(1, 1, depth / width);
    band.position.set(0, length * 0.26, -depth * 0.03);

    const pad = addCelMesh(
      group,
      new THREE.CapsuleGeometry(width * 0.32, Math.max(0.04, length * 0.34), 4, 10),
      isDistal ? trimMat : matTitanium,
      1.04
    );
    pad.scale.set(1.05, 1, 0.58);
    pad.position.set(0, length * 0.54, depth * 0.22);

    const seam = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(width * 0.14, length * 0.46, 0.03)),
      matEnergy
    );
    seam.position.set(0, length * 0.54, -depth * 0.43);
    group.add(seam);

    if (isDistal) {
      const tipDome = addCelMesh(
        group,
        new THREE.SphereGeometry(width * 0.45, 14, 12),
        trimMat,
        1.06
      );
      tipDome.scale.set(0.95, 1.15, 0.88);
      tipDome.position.set(0, length * 0.86, 0.01);

      const tipHalo = new THREE.Mesh(
        trackGeom(new THREE.TorusGeometry(width * 0.38, 0.016, 10, 22)),
        matEnergy
      );
      tipHalo.rotation.x = Math.PI / 2;
      tipHalo.position.set(0, length * 0.74, 0.01);
      group.add(tipHalo);
    }

    return group;
  };

  const buildFinger = (name, config) => {
    const { basePos, baseRot, lengths, widths, depths, useCrimsonProximal = true } = config;

    const base = new THREE.Group();
    base.name = `${name}_Base`;
    base.position.set(...basePos);
    base.rotation.set(...baseRot);
    base.add(buildServoJoint(widths[0] * 0.44, widths[0] * 1.12));

    const proximal = new THREE.Group();
    proximal.name = `${name}_Proximal`;
    proximal.add(
      buildPhalanxSegment(lengths[0], widths[0], depths[0], {
        primaryMat: useCrimsonProximal ? matCrimson : matGold,
        trimMat: matGold,
      })
    );
    base.add(proximal);

    let middle = null;
    let lastJoint = proximal;
    if (lengths.length === 3) {
      middle = new THREE.Group();
      middle.name = `${name}_Middle`;
      middle.position.set(0, lengths[0], 0);
      middle.add(buildServoJoint(widths[1] * 0.4, widths[1] * 1.06));
      middle.add(
        buildPhalanxSegment(lengths[1], widths[1], depths[1], {
          primaryMat: matGold,
          trimMat: matCrimson,
        })
      );
      proximal.add(middle);
      lastJoint = middle;
    }

    const dIdx = lengths.length - 1;
    const distal = new THREE.Group();
    distal.name = `${name}_Distal`;
    distal.position.set(0, lengths[dIdx - 1], 0);
    distal.add(buildServoJoint(widths[dIdx] * 0.38, widths[dIdx] * 1.02));
    distal.add(
      buildPhalanxSegment(lengths[dIdx], widths[dIdx], depths[dIdx], {
        isDistal: true,
        primaryMat: matCrimson,
        trimMat: matGold,
      })
    );
    lastJoint.add(distal);

    const tipMarker = new THREE.Object3D();
    tipMarker.name = `${name}_Tip`;
    tipMarker.position.set(0, lengths[dIdx] * 1.02, depths[dIdx] * 0.14);
    distal.add(tipMarker);

    return { base, proximal, middle, distal, tipMarker };
  };

  const buildPauldron = (mirror = 1) => {
    const pGroup = new THREE.Group();
    const upperCap = createBeveledPlate(
      [
        [-0.36, -0.18],
        [0.36, -0.18],
        [0.44, 0.14],
        [0.0, 0.28],
        [-0.44, 0.14],
      ],
      0.48,
      0.035,
      matCrimson,
      1.045
    );
    upperCap.rotation.y = Math.PI / 2;
    upperCap.rotation.z = mirror * -0.35;
    upperCap.position.set(mirror * 0.14, 0.08, 0);
    pGroup.add(upperCap);

    const goldRim = createBeveledPlate(
      [
        [-0.3, -0.06],
        [0.3, -0.06],
        [0.36, 0.08],
        [-0.36, 0.08],
      ],
      0.52,
      0.025,
      matGold,
      1.045
    );
    goldRim.rotation.y = Math.PI / 2;
    goldRim.rotation.z = mirror * -0.38;
    goldRim.position.set(mirror * 0.18, -0.04, 0);
    pGroup.add(goldRim);

    return pGroup;
  };

  const buildHelmet = () => {
    const head = new THREE.Group();
    head.name = 'HeadGroup';

    // Armored neck column
    const neck = addCelMesh(
      head,
      new THREE.CylinderGeometry(0.2, 0.25, 0.28, 14),
      matTitanium,
      1.045
    );
    neck.position.set(0, 0.1, -0.02);

    // Main sculpted crimson helmet cranium
    const cranium = addCelMesh(
      head,
      new THREE.SphereGeometry(0.36, 20, 16),
      matCrimson,
      1.055
    );
    cranium.scale.set(0.92, 1.08, 1.06);
    cranium.position.set(0, 0.42, -0.01);

    // Center gold crown crest
    const crest = createBeveledPlate(
      [
        [-0.055, -0.22],
        [0.055, -0.22],
        [0.038, 0.24],
        [0, 0.28],
        [-0.038, 0.24],
      ],
      0.42,
      0.018,
      matGold,
      1.05
    );
    crest.rotation.x = -0.32;
    crest.position.set(0, 0.62, 0.04);
    head.add(crest);

    // Brushed gold angular mecha faceplate mask
    const faceplate = createBeveledPlate(
      [
        [-0.21, -0.22],
        [-0.1, -0.29],
        [0.1, -0.29],
        [0.21, -0.22],
        [0.26, 0.08],
        [0.16, 0.22],
        [0, 0.15],
        [-0.16, 0.22],
        [-0.26, 0.08],
      ],
      0.14,
      0.028,
      matGold,
      1.05
    );
    faceplate.position.set(0, 0.39, 0.28);
    head.add(faceplate);

    // Crimson chin guard
    const chin = createBeveledPlate(
      [
        [-0.11, -0.08],
        [0.11, -0.08],
        [0.14, 0.06],
        [-0.14, 0.06],
      ],
      0.12,
      0.02,
      matCrimson,
      1.05
    );
    chin.position.set(0, 0.15, 0.31);
    head.add(chin);

    // Fierce Glowing Dual Visor Eyes
    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.115, 0.032, 0.04)),
        matVisor
      );
      eye.position.set(side * 0.115, 0.44, 0.365);
      eye.rotation.z = side * 0.16;
      eye.rotation.y = side * -0.22;
      head.add(eye);
    });

    // Side ear comms pods
    [-1, 1].forEach((side) => {
      const pod = addCelMesh(
        head,
        new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14),
        matTitanium,
        1.05
      );
      pod.rotation.z = Math.PI / 2;
      pod.position.set(side * 0.33, 0.41, 0.02);
    });

    return head;
  };

  // ==========================================
  // ROOT SCENE HIERARCHY: STANDING ARMORED HERO
  // ==========================================
  const root = new THREE.Group();
  root.name = 'GauntletRoot';

  const torso = new THREE.Group();
  torso.name = 'TorsoGroup';
  // Positioned right-of-center so both the standing hero and his raised right gauntlet fill the frame symmetrically
  torso.position.set(0.64, -0.95, -0.52);
  root.add(torso);

  // Inner titanium undersuit abdomen & spine
  const spine = addCelMesh(
    torso,
    new THREE.CapsuleGeometry(0.42, 0.85, 8, 16),
    matTitanium,
    1.04
  );
  spine.scale.set(1.22, 1, 0.72);
  spine.position.set(0, 0.42, 0);

  // Segmented gold abdominal plates
  [0.02, 0.2, 0.38].forEach((abY, idx) => {
    const w = 0.34 + idx * 0.05;
    const abPlate = createBeveledPlate(
      [
        [-w, -0.06],
        [w, -0.06],
        [w * 1.08, 0.06],
        [-w * 1.08, 0.06],
      ],
      0.1,
      0.02,
      idx % 2 === 0 ? matGold : matCrimson,
      1.045
    );
    abPlate.position.set(0, abY, 0.28 + idx * 0.015);
    torso.add(abPlate);
  });

  // Broad V-Tapered Crimson Chest Carapace
  const chestPlate = createBeveledPlate(
    [
      [-0.52, -0.22],
      [-0.24, -0.34],
      [0.24, -0.34],
      [0.52, -0.22],
      [0.68, 0.24],
      [0.36, 0.38],
      [0, 0.28],
      [-0.36, 0.38],
      [-0.68, 0.24],
    ],
    0.26,
    0.04,
    matCrimson,
    1.045
  );
  chestPlate.position.set(0, 0.76, 0.2);
  torso.add(chestPlate);

  // Gold collarbone & sternum trim frame
  const sternumTrim = createBeveledPlate(
    [
      [-0.44, 0.06],
      [-0.2, -0.18],
      [0.2, -0.18],
      [0.44, 0.06],
      [0.32, 0.24],
      [0, 0.14],
      [-0.32, 0.24],
    ],
    0.1,
    0.025,
    matGold,
    1.05
  );
  sternumTrim.position.set(0, 0.84, 0.33);
  torso.add(sternumTrim);

  // Glowing Chest Arc-Core Emitter
  const chestBezel = addCelMesh(
    torso,
    new THREE.TorusGeometry(0.15, 0.028, 12, 24),
    matGold,
    1.05
  );
  chestBezel.position.set(0, 0.78, 0.39);

  const chestCore = new THREE.Mesh(
    trackGeom(new THREE.OctahedronGeometry(0.125, 1)),
    matEnergy
  );
  chestCore.scale.set(1, 1, 0.45);
  chestCore.position.set(0, 0.78, 0.39);
  torso.add(chestCore);

  // Helmet / Head mounted on top of torso
  const head = buildHelmet();
  head.position.set(0, 1.12, 0.04);
  torso.add(head);

  // Left Shoulder & Left Arm (Screen-Right side, heroic relaxed power stance)
  const leftShoulder = new THREE.Group();
  leftShoulder.name = 'LeftShoulder';
  leftShoulder.position.set(0.76, 0.98, 0.02);
  leftShoulder.add(buildPauldron(1));

  const leftUpper = addCelMesh(
    leftShoulder,
    new THREE.CapsuleGeometry(0.19, 0.56, 6, 12),
    matCrimson,
    1.05
  );
  leftUpper.position.set(0.08, -0.38, 0);

  const leftForearm = addCelMesh(
    leftShoulder,
    new THREE.CapsuleGeometry(0.17, 0.54, 6, 12),
    matGold,
    1.05
  );
  leftForearm.position.set(0.14, -0.96, 0.12);
  leftForearm.rotation.x = -0.25;
  torso.add(leftShoulder);

  // ========================================================
  // RIGHT SHOULDER -> ELBOW -> FOREARM CUFF -> GAUNTLET HAND
  // ========================================================
  const rightShoulder = new THREE.Group();
  rightShoulder.name = 'RightShoulder';
  rightShoulder.position.set(-0.76, 0.98, 0.08);
  rightShoulder.add(buildPauldron(-1));

  addCelMesh(rightShoulder, new THREE.SphereGeometry(0.22, 16, 12), matTitanium, 1.04);

  // Upper arm extending down to the elbow (-Y along local upper arm)
  const rightBicep = addCelMesh(
    rightShoulder,
    new THREE.CapsuleGeometry(0.19, 0.48, 6, 14),
    matTitanium,
    1.045
  );
  rightBicep.position.set(0, -0.34, 0);

  const bicepArmor = createBeveledPlate(
    [
      [-0.17, -0.22],
      [0.17, -0.22],
      [0.2, 0.18],
      [0, 0.24],
      [-0.2, 0.18],
    ],
    0.22,
    0.025,
    matCrimson,
    1.05
  );
  bicepArmor.position.set(-0.03, -0.34, 0.1);
  rightShoulder.add(bicepArmor);

  // Elbow Joint at bottom of upper arm
  const rightElbow = new THREE.Group();
  rightElbow.name = 'RightElbow';
  rightElbow.position.set(0, -0.68, 0);
  addCelMesh(rightElbow, new THREE.SphereGeometry(0.2, 16, 12), matGold, 1.05);
  rightShoulder.add(rightElbow);
  torso.add(rightShoulder);

  // GauntletAssembly attached at Elbow (scaled 0.72 so gauntlet matches heroic anatomical hand scale!)
  // In GauntletAssembly local space: ForearmCuff runs y = -1.65..-0.70, WristJoint is at y = -0.68,
  // so offsetting GauntletAssembly by y = +1.70 places the bottom of ForearmCuff directly at RightElbow (0,0,0)!
  const gauntletHolder = new THREE.Group();
  gauntletHolder.name = 'GauntletHolder';
  const gScale = 0.72;
  gauntletHolder.scale.setScalar(gScale);
  gauntletHolder.position.set(0, 1.66 * gScale, 0);
  rightElbow.add(gauntletHolder);

  // Forearm Cuff
  const cuff = new THREE.Group();
  cuff.name = 'ForearmCuff';
  const sleeve = addCelMesh(
    cuff,
    new THREE.CylinderGeometry(0.41, 0.5, 1.02, 16),
    matTitanium,
    1.045
  );
  sleeve.position.y = -1.22;

  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    const panel = createBeveledPlate(
      [
        [-0.14, -0.38],
        [0.14, -0.38],
        [0.17, 0.35],
        [0, 0.42],
        [-0.17, 0.35],
      ],
      0.08,
      0.02,
      i % 2 === 0 ? matCrimson : matGold,
      1.05
    );
    panel.position.set(Math.sin(angle) * 0.44, -1.22, Math.cos(angle) * 0.44);
    panel.rotation.y = angle;
    panel.rotation.x = 0.06;
    cuff.add(panel);
  }

  [-0.82, -1.08, -1.58].forEach((yPos, idx) => {
    const ring = addCelMesh(
      cuff,
      new THREE.TorusGeometry(0.44 + idx * 0.03, 0.034, 12, 28),
      matGold,
      1.05
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = yPos;
  });

  [-0.46, 0.46].forEach((xPos) => {
    const vent = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.045, 0.58, 0.09)),
      matEnergy
    );
    vent.position.set(xPos, -1.2, 0.08);
    cuff.add(vent);
  });
  gauntletHolder.add(cuff);

  // Wrist Joint
  const wrist = new THREE.Group();
  wrist.name = 'WristJoint';
  wrist.position.set(0, -0.68, 0);
  addCelMesh(wrist, new THREE.SphereGeometry(0.33, 18, 14), matTitanium, 1.04);
  gauntletHolder.add(wrist);

  // Palm Assembly + 6 Faceted Cosmic Gems
  const palm = new THREE.Group();
  palm.name = 'PalmAssembly';
  palm.position.set(0, 0.52, 0);

  const palmShape = [
    [-0.42, -0.52],
    [0.44, -0.52],
    [0.52, -0.05],
    [0.44, 0.48],
    [0.12, 0.56],
    [-0.22, 0.54],
    [-0.48, 0.36],
    [-0.48, -0.15],
  ];

  palm.add(createBeveledPlate(palmShape, 0.24, 0.035, matTitanium, 1.04));

  const dorsalShell = createBeveledPlate(
    palmShape.map(([x, y]) => [x * 0.94, y * 0.92]),
    0.1,
    0.04,
    matCrimson,
    1.045
  );
  dorsalShell.position.z = -0.13;
  palm.add(dorsalShell);

  const chevron = createBeveledPlate(
    [
      [-0.34, -0.2],
      [0.0, -0.36],
      [0.34, -0.2],
      [0.28, 0.28],
      [0.0, 0.15],
      [-0.28, 0.28],
    ],
    0.06,
    0.025,
    matGold,
    1.05
  );
  chevron.position.z = -0.19;
  palm.add(chevron);

  const palmarPlate = createBeveledPlate(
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
    matCrimson,
    1.045
  );
  palmarPlate.position.z = 0.13;
  palm.add(palmarPlate);

  const coreHousing = addCelMesh(
    palm,
    new THREE.CylinderGeometry(0.19, 0.22, 0.07, 24),
    matTitanium,
    1.04
  );
  coreHousing.rotation.x = Math.PI / 2;
  coreHousing.position.set(0.0, 0.02, 0.18);

  const coreBezel = addCelMesh(
    palm,
    new THREE.TorusGeometry(0.165, 0.024, 12, 28),
    matGold,
    1.05
  );
  coreBezel.position.set(0.0, 0.02, 0.22);

  const coreEmitter = new THREE.Mesh(
    trackGeom(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24)),
    matEnergy
  );
  coreEmitter.rotation.x = Math.PI / 2;
  coreEmitter.position.set(0.0, 0.02, 0.215);
  palm.add(coreEmitter);

  const knuckleBar = createBeveledPlate(
    [
      [-0.46, -0.07],
      [0.42, -0.07],
      [0.45, 0.07],
      [-0.44, 0.07],
    ],
    0.2,
    0.025,
    matGold,
    1.045
  );
  knuckleBar.position.set(-0.02, 0.49, -0.06);
  palm.add(knuckleBar);

  const gemMeshes = [];
  GEM_DEFS.forEach((gemDef, idx) => {
    const gemHolder = new THREE.Group();
    gemHolder.position.set(...gemDef.pos);

    const bezel = new THREE.Mesh(
      trackGeom(new THREE.TorusGeometry(gemDef.scale * 1.05, gemDef.scale * 0.24, 10, 20)),
      matGold
    );
    gemHolder.add(bezel);

    const crystal = new THREE.Mesh(
      trackGeom(new THREE.OctahedronGeometry(gemDef.scale, 1)),
      gemMaterials[idx]
    );
    crystal.scale.set(0.88, 1.16, 0.65);
    gemHolder.add(crystal);

    palm.add(gemHolder);
    gemMeshes.push(crystal);
  });

  wrist.add(palm);

  // Articulated 5 Fingers
  const thumb = buildFinger('Thumb', {
    basePos: [0.46, -0.14, 0.16],
    baseRot: GAUNTLET_POSES.reveal.thumbBase,
    lengths: [0.44, 0.36],
    widths: [0.22, 0.19],
    depths: [0.2, 0.17],
    useCrimsonProximal: false,
  });
  palm.add(thumb.base);

  const index = buildFinger('Index', {
    basePos: [0.3, 0.54, 0.02],
    baseRot: [0, 0, -0.06],
    lengths: [0.46, 0.34, 0.28],
    widths: [0.19, 0.17, 0.15],
    depths: [0.18, 0.16, 0.14],
  });
  palm.add(index.base);

  const middle = buildFinger('Middle', {
    basePos: [0.06, 0.56, 0.02],
    baseRot: [0, 0, 0.0],
    lengths: [0.52, 0.38, 0.3],
    widths: [0.2, 0.18, 0.16],
    depths: [0.19, 0.17, 0.15],
  });
  palm.add(middle.base);

  const ring = buildFinger('Ring', {
    basePos: [-0.18, 0.53, 0.02],
    baseRot: [0, 0, 0.04],
    lengths: [0.47, 0.34, 0.27],
    widths: [0.18, 0.16, 0.14],
    depths: [0.17, 0.15, 0.14],
  });
  palm.add(ring.base);

  const pinky = buildFinger('Pinky', {
    basePos: [-0.4, 0.45, 0.02],
    baseRot: [0, 0, 0.09],
    lengths: [0.38, 0.27, 0.23],
    widths: [0.16, 0.14, 0.13],
    depths: [0.16, 0.14, 0.13],
  });
  palm.add(pinky.base);

  // Apply charge pose to compute exact SnapContactPoint
  const setRot = (obj, r) => obj.rotation.set(r[0], r[1], r[2]);
  const cp = GAUNTLET_POSES.charge;
  setRot(torso, cp.torsoRot);
  setRot(head, cp.headRot);
  setRot(rightShoulder, cp.rightShoulder);
  setRot(rightElbow, cp.rightElbow);
  setRot(leftShoulder, cp.leftShoulder);
  setRot(wrist, cp.wrist);
  setRot(thumb.base, cp.thumbBase);
  setRot(thumb.proximal, cp.thumbProx);
  setRot(thumb.distal, cp.thumbDist);
  setRot(middle.proximal, cp.middleProx);
  setRot(middle.middle, cp.middleMid);
  setRot(middle.distal, cp.middleDist);

  root.updateMatrixWorld(true);
  const tWorld = new THREE.Vector3();
  const mWorld = new THREE.Vector3();
  thumb.tipMarker.getWorldPosition(tWorld);
  middle.tipMarker.getWorldPosition(mWorld);
  const pinchWorld = tWorld.clone().add(mWorld).multiplyScalar(0.5);

  const snapContact = new THREE.Object3D();
  snapContact.name = 'SnapContactPoint';
  palm.worldToLocal(pinchWorld);
  snapContact.position.copy(pinchWorld);
  palm.add(snapContact);

  const headAnchor = new THREE.Object3D();
  headAnchor.name = 'HeadEyeAnchor';
  headAnchor.position.set(0, 0.43, 0.3);
  head.add(headAnchor);

  const nodes = {
    torso,
    head,
    headAnchor,
    rightShoulder,
    rightElbow,
    leftShoulder,
    wrist,
    thumbBase: thumb.base,
    thumbProx: thumb.proximal,
    thumbDist: thumb.distal,
    indexProx: index.proximal,
    indexMid: index.middle,
    indexDist: index.distal,
    middleProx: middle.proximal,
    middleMid: middle.middle,
    middleDist: middle.distal,
    ringProx: ring.proximal,
    ringMid: ring.middle,
    ringDist: ring.distal,
    pinkyProx: pinky.proximal,
    pinkyMid: pinky.middle,
    pinkyDist: pinky.distal,
    thumbTip: thumb.tipMarker,
    middleTip: middle.tipMarker,
    snapContact,
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    nodes,
    matEnergy,
    matVisor,
    gemMaterials,
    gemMeshes,
    dispose,
  };
}
