import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const SOURCE_URL = 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Xbot.glb';
const OUTPUT_PATH = path.resolve(process.cwd(), 'public/models/crimson-hero.glb');

const CRIMSON = [0x7c, 0x0a, 0x16];
const DEEP_CRIMSON = [0x54, 0x07, 0x10];
const OBSIDIAN_CRIMSON = [0x1c, 0x08, 0x0e];
const GOLD = [0xd8, 0x9b, 0x24];
const BURNISHED_GOLD = [0xbe, 0x81, 0x1a];
const FACE_GOLD = [0xde, 0xa8, 0x32];
const DARK_SEAM = [0x14, 0x17, 0x22];

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function srgbByteToLinearByte(c) {
  const v = c / 255;
  const lin = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return Math.max(0, Math.min(255, Math.round(lin * 255)));
}

function lerpColor(a, b, t) {
  const k = clamp01(t);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function parseGlb(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) throw new Error('Invalid GLB magic');
  const jsonLen = view.getUint32(12, true);
  const jsonStr = Buffer.from(buffer.buffer, buffer.byteOffset + 20, jsonLen).toString('utf8');
  const gltf = JSON.parse(jsonStr);
  const binHeaderOffset = 20 + jsonLen;
  const binLen = view.getUint32(binHeaderOffset, true);
  const bin = Buffer.from(buffer.buffer, buffer.byteOffset + binHeaderOffset + 8, binLen);
  return { gltf, bin };
}

function readAccessorArray(gltf, bin, accessorIndex) {
  const acc = gltf.accessors[accessorIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const comps = acc.type === 'VEC4' ? 4 : acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : acc.type === 'MAT4' ? 16 : 1;
  const count = acc.count * comps;

  if (acc.componentType === 5126) {
    return Float32Array.from(
      new Float32Array(bin.buffer, bin.byteOffset + byteOffset, count)
    );
  }
  if (acc.componentType === 5123) {
    return Uint16Array.from(
      new Uint16Array(bin.buffer, bin.byteOffset + byteOffset, count)
    );
  }
  if (acc.componentType === 5121) {
    return Uint8Array.from(
      new Uint8Array(bin.buffer, bin.byteOffset + byteOffset, count)
    );
  }
  throw new Error(`Unsupported componentType ${acc.componentType}`);
}

function packGlb(gltf, binChunks) {
  const totalBinLen = binChunks.reduce((sum, b) => sum + b.byteLength, 0);
  const paddedBinLen = (totalBinLen + 3) & ~3;
  const binPad = paddedBinLen - totalBinLen;

  const jsonBuffer = Buffer.from(JSON.stringify(gltf), 'utf8');
  const paddedJsonLen = (jsonBuffer.byteLength + 3) & ~3;
  const jsonPad = paddedJsonLen - jsonBuffer.byteLength;

  const totalLen = 12 + 8 + paddedJsonLen + 8 + paddedBinLen;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonChunkHdr = Buffer.alloc(8);
  jsonChunkHdr.writeUInt32LE(paddedJsonLen, 0);
  jsonChunkHdr.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binChunkHdr = Buffer.alloc(8);
  binChunkHdr.writeUInt32LE(paddedBinLen, 0);
  binChunkHdr.writeUInt32LE(0x004e4942, 4); // BIN

  return Buffer.concat([
    header,
    jsonChunkHdr,
    jsonBuffer,
    Buffer.alloc(jsonPad, 0x20),
    binChunkHdr,
    ...binChunks,
    Buffer.alloc(binPad, 0x00),
  ]);
}

function normalizeWeightsToUint8(weightsF32) {
  const out = new Uint8Array(weightsF32.length);
  const count = weightsF32.length / 4;
  for (let i = 0; i < count; i += 1) {
    const o = i * 4;
    const sum = weightsF32[o] + weightsF32[o + 1] + weightsF32[o + 2] + weightsF32[o + 3];
    if (sum <= 0) {
      out[o] = 255;
      out[o + 1] = 0;
      out[o + 2] = 0;
      out[o + 3] = 0;
      continue;
    }
    const vals = [0, 1, 2, 3].map((k) => Math.max(0, Math.round((weightsF32[o + k] / sum) * 255)));
    let total = vals[0] + vals[1] + vals[2] + vals[3];
    // Adjust largest component so byte sum equals exactly 255
    if (total !== 255) {
      let maxIdx = 0;
      for (let k = 1; k < 4; k += 1) {
        if (vals[k] > vals[maxIdx]) maxIdx = k;
      }
      vals[maxIdx] = Math.max(0, Math.min(255, vals[maxIdx] + (255 - total)));
    }
    out[o] = vals[0];
    out[o + 1] = vals[1];
    out[o + 2] = vals[2];
    out[o + 3] = vals[3];
  }
  return out;
}

function computeArmorColors(pos, joints, weights, jointNames) {
  const count = pos.length / 3;
  const colors = new Uint8Array(count * 4);

  const gauntletSet = new Set([
    'mixamorig:RightForeArm',
    'mixamorig:RightHand',
    'mixamorig:RightHandThumb1',
    'mixamorig:RightHandThumb2',
    'mixamorig:RightHandThumb3',
    'mixamorig:RightHandThumb4',
    'mixamorig:RightHandIndex1',
    'mixamorig:RightHandIndex2',
    'mixamorig:RightHandIndex3',
    'mixamorig:RightHandIndex4',
    'mixamorig:RightHandMiddle1',
    'mixamorig:RightHandMiddle2',
    'mixamorig:RightHandMiddle3',
    'mixamorig:RightHandMiddle4',
    'mixamorig:RightHandRing1',
    'mixamorig:RightHandRing2',
    'mixamorig:RightHandRing3',
    'mixamorig:RightHandRing4',
    'mixamorig:RightHandPinky1',
    'mixamorig:RightHandPinky2',
    'mixamorig:RightHandPinky3',
    'mixamorig:RightHandPinky4',
  ]);
  const rightHandSet = new Set(
    [...gauntletSet].filter((n) => n !== 'mixamorig:RightForeArm')
  );
  const headSet = new Set(['mixamorig:Head', 'mixamorig:HeadTop_End']);
  const lowerBodySet = new Set([
    'mixamorig:Hips',
    'mixamorig:LeftUpLeg',
    'mixamorig:LeftLeg',
    'mixamorig:LeftFoot',
    'mixamorig:LeftToeBase',
    'mixamorig:LeftToe_End',
    'mixamorig:RightUpLeg',
    'mixamorig:RightLeg',
    'mixamorig:RightFoot',
    'mixamorig:RightToeBase',
    'mixamorig:RightToe_End',
  ]);

  for (let i = 0; i < count; i += 1) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];

    let gauntletW = 0;
    let handW = 0;
    let headW = 0;
    let lowerW = 0;
    let leftWristW = 0;

    for (let k = 0; k < 4; k += 1) {
      const jIdx = joints[i * 4 + k];
      const w = weights[i * 4 + k];
      const name = jointNames[jIdx] || '';
      if (gauntletSet.has(name)) gauntletW += w;
      if (rightHandSet.has(name)) handW += w;
      if (headSet.has(name)) headW += w;
      if (lowerBodySet.has(name)) lowerW += w;
      if (name === 'mixamorig:LeftHand' || name === 'mixamorig:LeftForeArm') leftWristW += w;
    }

    let rgb = CRIMSON;

    if (gauntletW > 0.45 && (handW >= 0.1 || x <= -0.31)) {
      // Ornate Sovereign Gold Gauntlet starting cleanly below elbow cuff
      rgb = GOLD;
      // Recessed crimson armor plates on mid-forearm outer shell
      if (handW < 0.25 && x < -0.37 && x > -0.57 && Math.abs(z) < 0.036) {
        rgb = lerpColor(GOLD, CRIMSON, 0.85);
      } else if (handW > 0.4 && x < -0.68) {
        // Warm burnished gold articulation on fingers
        rgb = lerpColor(GOLD, BURNISHED_GOLD, 0.35);
      }
    } else if (headW > 0.45) {
      // Sculpted Crimson helmet shell with sharp Gold faceplate & dark mechanical visor seam
      rgb = CRIMSON;
      const inEyeGroove = z > 0.055 && y > 1.632 && y < 1.664 && Math.abs(x) < 0.055;
      const inMaskBorder =
        z > 0.044 &&
        y > 1.56 &&
        y < 1.718 &&
        ((Math.abs(x) > 0.056 && Math.abs(x) < 0.065) || (y > 1.706 && Math.abs(x) < 0.065));
      const inFaceMask =
        z > 0.042 &&
        Math.abs(x) < 0.064 &&
        y > 1.565 &&
        y < 1.715;
      if (inEyeGroove || inMaskBorder) {
        rgb = DARK_SEAM;
      } else if (inFaceMask) {
        const edgeX = clamp01((0.064 - Math.abs(x)) / 0.01);
        const edgeY = clamp01(Math.min(y - 1.565, 1.715 - y) / 0.012);
        const edgeZ = clamp01((z - 0.042) / 0.012);
        rgb = lerpColor(CRIMSON, FACE_GOLD, Math.min(edgeX, edgeY, edgeZ));
      }
    } else if (lowerW > 0.5 && y < 1.06) {
      // Sleek dark crimson-obsidian lower armor
      const t = clamp01((1.06 - y) / 0.35);
      rgb = lerpColor(DEEP_CRIMSON, OBSIDIAN_CRIMSON, t);
    } else {
      // Upper torso & left arm: Deep Metallic Crimson + stylized Gold armor trims
      rgb = CRIMSON;

      // Smooth sternum V-crest around chest reactor (eliminates jagged vertex triangles)
      const halfVWidth = 0.085 * clamp01((y - 1.24) * 3.8);
      if (z > 0.075 && y > 1.26 && y < 1.46 && Math.abs(x) < halfVWidth + 0.015) {
        const vx = clamp01((halfVWidth + 0.015 - Math.abs(x)) / 0.022);
        const vy = clamp01(Math.min(y - 1.26, 1.46 - y) / 0.025);
        const vz = clamp01((z - 0.075) / 0.02);
        rgb = lerpColor(CRIMSON, BURNISHED_GOLD, Math.min(vx, vy, vz) * 0.9);
      } else if (leftWristW > 0.5 && x > 0.56) {
        // Subtle left wrist gold cuff trim
        rgb = lerpColor(CRIMSON, BURNISHED_GOLD, clamp01((x - 0.56) / 0.05) * 0.75);
      }
    }

    colors[i * 4] = srgbByteToLinearByte(rgb[0]);
    colors[i * 4 + 1] = srgbByteToLinearByte(rgb[1]);
    colors[i * 4 + 2] = srgbByteToLinearByte(rgb[2]);
    colors[i * 4 + 3] = 255;
  }

  return colors;
}

function measureSurfaceLandmarks(scene) {
  scene.updateMatrixWorld(true);
  let surfaceMesh = null;
  const bones = {};
  scene.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.name === 'Beta_Surface') {
      surfaceMesh = obj;
    }
    if (obj.isBone) {
      bones[obj.name] = obj;
    }
  });
  if (!surfaceMesh) throw new Error('Beta_Surface not found in parsed GLB');

  const posAttr = surfaceMesh.geometry.getAttribute('position');
  const skinIdxAttr = surfaceMesh.geometry.getAttribute('skinIndex');
  const skinWeightAttr = surfaceMesh.geometry.getAttribute('skinWeight');
  const skeletonBones = surfaceMesh.skeleton.bones;

  const findHighestAlong = (boneName, filterFn, scoreFn) => {
    const bone = bones[boneName];
    if (!bone) return null;
    const invBoneMat = new THREE.Matrix4().copy(bone.matrixWorld).invert();
    const worldVec = new THREE.Vector3();
    const localVec = new THREE.Vector3();

    let bestScore = -Infinity;
    let bestLocal = null;

    for (let i = 0; i < posAttr.count; i += 1) {
      let wBone = 0;
      for (let k = 0; k < 4; k += 1) {
        const b = skeletonBones[skinIdxAttr.getComponent(i, k)];
        if (b && b.name === boneName) {
          wBone += skinWeightAttr.getComponent(i, k);
        }
      }
      if (wBone < 0.25) continue;

      surfaceMesh.getVertexPosition(i, worldVec).applyMatrix4(surfaceMesh.matrixWorld);
      localVec.copy(worldVec).applyMatrix4(invBoneMat);

      if (!filterFn(localVec, worldVec)) continue;
      const sc = scoreFn(localVec, worldVec);
      if (sc > bestScore) {
        bestScore = sc;
        bestLocal = localVec.clone();
      }
    }
    return bestLocal;
  };

  // Note: GLTFLoader sanitizes colons ('mixamorig:Head' -> 'mixamorigHead')
  // In Mixamo T-pose: Head faces +Z, RightHand extends along -X, palm faces -Y, dorsum faces +Y.
  const headVisor = findHighestAlong(
    'mixamorigHead',
    (l) => Math.abs(l.x) < 1.5 && l.y > 4.5 && l.y < 8.5,
    (l) => l.z
  );
  const chestCore = findHighestAlong(
    'mixamorigSpine2',
    (l) => Math.abs(l.x) < 1.8 && l.y > 0 && l.y < 8.0,
    (l) => l.z
  );
  const handDorsumCenter = findHighestAlong(
    'mixamorigRightHand',
    (l) => l.x < -3.0 && l.x > -7.5 && Math.abs(l.z) < 2.2,
    (l) => l.y
  );
  const thumbKnuckle = findHighestAlong(
    'mixamorigRightHand',
    (l) => l.x < -1.8 && l.x > -5.5 && l.z > 1.5,
    (l) => l.y + l.z * 0.5
  );
  const indexKnuckle = findHighestAlong(
    'mixamorigRightHand',
    (l) => l.x < -7.0 && l.x > -10.5 && l.z > 1.0 && l.z < 3.5,
    (l) => l.y
  );
  const middleKnuckle = findHighestAlong(
    'mixamorigRightHand',
    (l) => l.x < -7.5 && l.x > -10.8 && Math.abs(l.z) < 1.0,
    (l) => l.y
  );
  const ringKnuckle = findHighestAlong(
    'mixamorigRightHand',
    (l) => l.x < -7.2 && l.x > -10.5 && l.z < -0.8 && l.z > -3.0,
    (l) => l.y
  );
  const pinkyKnuckle = findHighestAlong(
    'mixamorigRightHand',
    (l) => l.x < -6.5 && l.x > -9.8 && l.z < -2.6,
    (l) => l.y
  );
  const foreArmDorsal = findHighestAlong(
    'mixamorigRightForeArm',
    (l) => l.x < -10.0 && l.x > -20.0 && Math.abs(l.z) < 2.0,
    (l) => l.y
  );
  const leftEye = bones.mixamorigLeftEye?.position;
  const rightEye = bones.mixamorigRightEye?.position;

  const fmt = (v) =>
    v ? `[${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)}]` : 'null';

  console.log('\n=== Measured Local Bone Surface Landmarks (cm in Armature space) ===');
  console.log('LeftEye / RightEye bone  :', fmt(leftEye), '/', fmt(rightEye));
  console.log('Head front visor center  :', fmt(headVisor));
  console.log('Spine2 sternum front     :', fmt(chestCore));
  console.log('RightHand dorsum center  :', fmt(handDorsumCenter));
  console.log('RightHand thumb knuckle  :', fmt(thumbKnuckle));
  console.log('RightHand index knuckle  :', fmt(indexKnuckle));
  console.log('RightHand middle knuckle :', fmt(middleKnuckle));
  console.log('RightHand ring knuckle   :', fmt(ringKnuckle));
  console.log('RightHand pinky knuckle  :', fmt(pinkyKnuckle));
  console.log('RightForeArm dorsal ridge:', fmt(foreArmDorsal));
}

async function main() {
  console.log(`Downloading ${SOURCE_URL} ...`);
  const res = await fetch(SOURCE_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Xbot.glb: HTTP ${res.status}`);
  }
  const srcBuffer = Buffer.from(await res.arrayBuffer());
  const { gltf, bin } = parseGlb(srcBuffer);

  const skin = gltf.skins[0];
  const jointNames = skin.joints.map((nodeIdx) => gltf.nodes[nodeIdx]?.name || '');

  // Read inverseBindMatrices (accessor 6) verbatim
  const ibmSrcAcc = gltf.accessors[skin.inverseBindMatrices];
  const ibmSrcBv = gltf.bufferViews[ibmSrcAcc.bufferView];
  const ibmBuf = Buffer.from(
    bin.buffer,
    bin.byteOffset + (ibmSrcBv.byteOffset || 0) + (ibmSrcAcc.byteOffset || 0),
    ibmSrcAcc.count * 64
  );

  // Build compact buffer chunks & new accessors/bufferViews
  const binChunks = [];
  const bufferViews = [];
  const accessors = [];

  const appendChunk = (buf, byteStride = undefined) => {
    const byteOffset = binChunks.reduce((s, c) => s + c.byteLength, 0);
    const bv = { buffer: 0, byteOffset, byteLength: buf.byteLength };
    if (byteStride) bv.byteStride = byteStride;
    const bvIndex = bufferViews.length;
    bufferViews.push(bv);
    binChunks.push(buf);
    const rem = buf.byteLength % 4;
    if (rem !== 0) {
      binChunks.push(Buffer.alloc(4 - rem, 0));
    }
    return bvIndex;
  };

  // Accessor 0: inverseBindMatrices
  const ibmBvIdx = appendChunk(ibmBuf);
  const ibmAccIdx = accessors.length;
  accessors.push({
    bufferView: ibmBvIdx,
    componentType: 5126,
    count: ibmSrcAcc.count,
    type: 'MAT4',
  });

  const newMeshes = gltf.meshes.map((mesh, meshIdx) => {
    const newPrimitives = mesh.primitives.map((prim) => {
      const pos = readAccessorArray(gltf, bin, prim.attributes.POSITION);
      const norm = readAccessorArray(gltf, bin, prim.attributes.NORMAL);
      const joints = readAccessorArray(gltf, bin, prim.attributes.JOINTS_0);
      const weights = readAccessorArray(gltf, bin, prim.attributes.WEIGHTS_0);
      const indices = readAccessorArray(gltf, bin, prim.indices);

      const srcPosAcc = gltf.accessors[prim.attributes.POSITION];
      const vCount = srcPosAcc.count;

      const posBuf = Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength);
      const normBuf = Buffer.from(norm.buffer, norm.byteOffset, norm.byteLength);

      const jointsU8 = new Uint8Array(joints.length);
      for (let i = 0; i < joints.length; i += 1) {
        jointsU8[i] = joints[i];
      }
      const weightsU8 = normalizeWeightsToUint8(weights);
      const idxBuf = Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength);

      const posAccIdx = accessors.length;
      accessors.push({
        bufferView: appendChunk(posBuf),
        componentType: 5126,
        count: vCount,
        min: srcPosAcc.min,
        max: srcPosAcc.max,
        type: 'VEC3',
      });

      const normAccIdx = accessors.length;
      accessors.push({
        bufferView: appendChunk(normBuf),
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
      });

      const jointsAccIdx = accessors.length;
      accessors.push({
        bufferView: appendChunk(Buffer.from(jointsU8.buffer, jointsU8.byteOffset, jointsU8.byteLength)),
        componentType: 5121,
        count: vCount,
        type: 'VEC4',
      });

      const weightsAccIdx = accessors.length;
      accessors.push({
        bufferView: appendChunk(Buffer.from(weightsU8.buffer, weightsU8.byteOffset, weightsU8.byteLength)),
        componentType: 5121,
        normalized: true,
        count: vCount,
        type: 'VEC4',
      });

      const attributes = {
        POSITION: posAccIdx,
        NORMAL: normAccIdx,
        JOINTS_0: jointsAccIdx,
        WEIGHTS_0: weightsAccIdx,
      };

      // Bake Crimson-Gold vertex colors onto Beta_Surface (mesh 1, material 1)
      if (meshIdx === 1) {
        const colorsU8 = computeArmorColors(pos, joints, weights, jointNames);
        const colAccIdx = accessors.length;
        accessors.push({
          bufferView: appendChunk(Buffer.from(colorsU8.buffer, colorsU8.byteOffset, colorsU8.byteLength)),
          componentType: 5121,
          normalized: true,
          count: vCount,
          type: 'VEC4',
        });
        attributes.COLOR_0 = colAccIdx;
      }

      const indicesAccIdx = accessors.length;
      accessors.push({
        bufferView: appendChunk(idxBuf),
        componentType: 5123,
        count: indices.length,
        type: 'SCALAR',
      });

      return {
        attributes,
        indices: indicesAccIdx,
        material: prim.material,
      };
    });

    return {
      name: mesh.name,
      primitives: newPrimitives,
    };
  });

  const outGltf = {
    asset: {
      version: '2.0',
      generator: 'ClassroomHub Stylized Hero Builder (derived from Three.js Xbot.glb, MIT)',
    },
    scene: gltf.scene ?? 0,
    scenes: gltf.scenes,
    nodes: gltf.nodes,
    skins: [
      {
        joints: skin.joints,
        inverseBindMatrices: ibmAccIdx,
      },
    ],
    materials: gltf.materials.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: m.pbrMetallicRoughness,
    })),
    meshes: newMeshes,
    accessors,
    bufferViews,
    buffers: [
      {
        byteLength: binChunks.reduce((s, c) => s + c.byteLength, 0),
      },
    ],
  };

  const outBuffer = packGlb(outGltf, binChunks);
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, outBuffer);

  console.log(
    `Wrote ${OUTPUT_PATH} (${(outBuffer.byteLength / 1024).toFixed(1)} KB, down from ${(
      srcBuffer.byteLength / 1024
    ).toFixed(1)} KB)`
  );

  // Parse with Three.js GLTFLoader in Node to verify validity and measure landmarks
  const loader = new GLTFLoader();
  const ab = outBuffer.buffer.slice(outBuffer.byteOffset, outBuffer.byteOffset + outBuffer.byteLength);
  const parsed = await new Promise((resolve, reject) => {
    loader.parse(ab, '', resolve, reject);
  });
  measureSurfaceLandmarks(parsed.scene);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
