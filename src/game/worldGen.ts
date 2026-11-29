import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CHUNK_SIZE,
  ItemId,
  NodeKind,
  WATER_LEVEL,
  WildlifeKind,
  WorldBoat,
  WorldNode,
  WorldStructure,
  createSeededRng,
  getBiomeAt,
  getTerrainHeight,
} from '../shared/survivalTypes';

export interface ProceduralMaterials {
  terrain: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  palmBark: THREE.MeshStandardMaterial;
  foliageDark: THREE.MeshStandardMaterial;
  foliageLush: THREE.MeshStandardMaterial;
  palmFrond: THREE.MeshStandardMaterial;
  bananaLeaf: THREE.MeshStandardMaterial;
  bananaFruit: THREE.MeshStandardMaterial;
  coconut: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  flint: THREE.MeshStandardMaterial;
  herbFlower: THREE.MeshStandardMaterial;
  bamboo: THREE.MeshStandardMaterial;
  fern: THREE.MeshStandardMaterial;
  ember: THREE.MeshStandardMaterial;
  flame: THREE.MeshBasicMaterial;
  thatch: THREE.MeshStandardMaterial;
  boarCoat: THREE.MeshStandardMaterial;
  jaguarCoat: THREE.MeshStandardMaterial;
  caimanSkin: THREE.MeshStandardMaterial;
  tusk: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  crateIron: THREE.MeshStandardMaterial;
  boatWood: THREE.MeshStandardMaterial;
  boatTrim: THREE.MeshStandardMaterial;
  bananaBract: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 1,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createProceduralMaterials(renderer: THREE.WebGLRenderer): ProceduralMaterials {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const groundTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#dddcd2';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 3200; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        const r = 0.8 + Math.random() * 3.8;
        const roll = Math.random();
        ctx.fillStyle =
          roll > 0.65
            ? 'rgba(72,96,52,0.16)'
            : roll > 0.3
              ? 'rgba(75,60,42,0.14)'
              : 'rgba(255,250,235,0.16)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    10,
    maxAniso,
  );

  const barkTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#5a4431';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 160; i++) {
        const x = Math.random() * s;
        const w = 1.5 + Math.random() * 3.5;
        ctx.fillStyle = Math.random() > 0.45 ? '#3b291a' : '#735a41';
        ctx.fillRect(x, 0, w, s);
      }
      // Subtle moss/lichen flecks
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = 'rgba(88, 122, 62, 0.25)';
        ctx.fillRect(Math.random() * s, Math.random() * s, 4 + Math.random() * 6, 3 + Math.random() * 5);
      }
    },
    2,
    maxAniso,
  );

  const rockTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#7b807a';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(42,46,44,0.22)' : 'rgba(210,214,205,0.16)';
        ctx.fillRect(x, y, 2 + Math.random() * 7, 1.5 + Math.random() * 4);
      }
    },
    2,
    maxAniso,
  );

  const foliageTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#c8d6be';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(35,70,30,0.22)' : 'rgba(165,205,120,0.18)';
        ctx.beginPath();
        ctx.arc(Math.random() * s, Math.random() * s, 2 + Math.random() * 6, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    3,
    maxAniso,
  );

  const jaguarTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#cd8e39';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 48; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        const r = 4 + Math.random() * 5;
        ctx.strokeStyle = '#291b0f';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    },
    2,
    maxAniso,
  );

  const waterTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#1f7c78';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 360; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        ctx.fillStyle =
          Math.random() > 0.35 ? 'rgba(140, 232, 224, 0.16)' : 'rgba(18, 72, 74, 0.18)';
        ctx.beginPath();
        ctx.ellipse(x, y, 10 + Math.random() * 20, 2 + Math.random() * 3, 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    5,
    maxAniso,
  );

  const textures = [groundTex, barkTex, rockTex, foliageTex, jaguarTex, waterTex];

  const terrain = new THREE.MeshStandardMaterial({
    map: groundTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const water = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: 0x269b93,
    roughness: 0.08,
    metalness: 0.32,
    transparent: true,
    opacity: 0.84,
  });
  water.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uSunDir = { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() };
    water.userData.shader = shader;

    shader.vertexShader = `
      uniform float uTime;
      varying vec3 vWaterWorldPos;
      ${shader.vertexShader}
    `
      .replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 wPos = modelMatrix * vec4(transformed, 1.0);
        float w1 = sin(wPos.x * 0.55 + uTime * 1.9) * cos(wPos.z * 0.48 + uTime * 1.4) * 0.055;
        float w2 = sin((wPos.x + wPos.z) * 1.15 - uTime * 2.4) * 0.024;
        transformed.y += w1 + w2;
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );

    shader.fragmentShader = `
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vWaterWorldPos;
      ${shader.fragmentShader}
    `.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float causticA = sin(vWaterWorldPos.x * 0.9 + uTime * 2.1) * cos(vWaterWorldPos.z * 0.85 - uTime * 1.7);
      float causticB = sin((vWaterWorldPos.x - vWaterWorldPos.z) * 1.7 + uTime * 2.8);
      float shimmer = smoothstep(0.45, 0.98, (causticA + causticB) * 0.5 + 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.86, 0.84), shimmer * 0.28);
      float sunGlint = max(0.0, uSunDir.y) * smoothstep(0.76, 1.0, causticA * 0.5 + 0.5);
      diffuseColor.rgb += vec3(0.28, 0.32, 0.28) * sunGlint;
      `,
    );
  };

  const bark = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 0.92,
    metalness: 0.02,
  });

  const palmBark = new THREE.MeshStandardMaterial({
    map: barkTex,
    color: 0xbda78e,
    roughness: 0.88,
    metalness: 0.02,
  });

  const foliageDark = new THREE.MeshStandardMaterial({
    map: foliageTex,
    color: 0x2b5930,
    roughness: 0.66,
    metalness: 0.02,
  });

  const foliageLush = new THREE.MeshStandardMaterial({
    map: foliageTex,
    color: 0x45843b,
    roughness: 0.6,
    metalness: 0.02,
  });

  const palmFrond = new THREE.MeshStandardMaterial({
    map: foliageTex,
    color: 0x579440,
    roughness: 0.44,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const bananaLeaf = new THREE.MeshStandardMaterial({
    map: foliageTex,
    color: 0x65a340,
    roughness: 0.42,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const bananaFruit = new THREE.MeshStandardMaterial({
    color: 0xd9b838,
    roughness: 0.55,
    metalness: 0.02,
  });

  const coconut = new THREE.MeshStandardMaterial({
    color: 0x576d2b,
    roughness: 0.52,
    metalness: 0.04,
  });

  const rock = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: 0x868c84,
    roughness: 0.88,
    metalness: 0.06,
    flatShading: true,
  });

  const flint = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: 0x5a6063,
    roughness: 0.44,
    metalness: 0.24,
    flatShading: true,
  });

  const herbFlower = new THREE.MeshStandardMaterial({
    color: 0xe3b23c,
    roughness: 0.48,
    metalness: 0.06,
  });

  const bamboo = new THREE.MeshStandardMaterial({
    color: 0x6b8f42,
    roughness: 0.38,
    metalness: 0.05,
  });

  const fern = new THREE.MeshStandardMaterial({
    color: 0x3f7332,
    roughness: 0.65,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const ember = new THREE.MeshStandardMaterial({
    color: 0x3b2316,
    emissive: 0xd9480f,
    emissiveIntensity: 1.4,
    roughness: 0.85,
  });

  const flame = new THREE.MeshBasicMaterial({
    color: 0xff922b,
    transparent: true,
    opacity: 0.88,
  });

  const thatch = new THREE.MeshStandardMaterial({
    color: 0x76643a,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const boarCoat = new THREE.MeshStandardMaterial({
    color: 0x4b382e,
    roughness: 0.86,
    metalness: 0.03,
  });

  const jaguarCoat = new THREE.MeshStandardMaterial({
    map: jaguarTex,
    roughness: 0.64,
    metalness: 0.04,
  });

  const caimanSkin = new THREE.MeshStandardMaterial({
    color: 0x36492d,
    roughness: 0.56,
    metalness: 0.08,
    flatShading: true,
  });

  const tusk = new THREE.MeshStandardMaterial({
    color: 0xede6d3,
    roughness: 0.32,
    metalness: 0.05,
  });

  const crateWood = new THREE.MeshStandardMaterial({
    color: 0x7a5938,
    roughness: 0.85,
    metalness: 0.04,
  });

  const crateIron = new THREE.MeshStandardMaterial({
    color: 0x3e4447,
    roughness: 0.35,
    metalness: 0.78,
  });

  const boatWood = new THREE.MeshStandardMaterial({
    map: barkTex,
    color: 0x8d633d,
    roughness: 0.76,
    metalness: 0.04,
  });

  const boatTrim = new THREE.MeshStandardMaterial({
    color: 0x5c3c22,
    roughness: 0.82,
    metalness: 0.05,
  });

  const bananaBract = new THREE.MeshStandardMaterial({
    color: 0x6b2137,
    roughness: 0.58,
    metalness: 0.04,
  });

  const allMaterials = [
    terrain,
    water,
    bark,
    palmBark,
    foliageDark,
    foliageLush,
    palmFrond,
    bananaLeaf,
    bananaFruit,
    coconut,
    rock,
    flint,
    herbFlower,
    bamboo,
    fern,
    ember,
    flame,
    thatch,
    boarCoat,
    jaguarCoat,
    caimanSkin,
    tusk,
    crateWood,
    crateIron,
    boatWood,
    boatTrim,
    bananaBract,
  ];

  return {
    terrain,
    water,
    bark,
    palmBark,
    foliageDark,
    foliageLush,
    palmFrond,
    bananaLeaf,
    bananaFruit,
    coconut,
    rock,
    flint,
    herbFlower,
    bamboo,
    fern,
    ember,
    flame,
    thatch,
    boarCoat,
    jaguarCoat,
    caimanSkin,
    tusk,
    crateWood,
    crateIron,
    boatWood,
    boatTrim,
    bananaBract,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      allMaterials.forEach((m) => m.dispose());
    },
  };
}

export interface SharedGeometries {
  treeWood: THREE.BufferGeometry;
  treeCanopyDark: THREE.BufferGeometry;
  treeCanopyLush: THREE.BufferGeometry;
  treeVines: THREE.BufferGeometry;
  palmTrunk: THREE.BufferGeometry;
  palmCrownShaft: THREE.CylinderGeometry;
  palmCoconuts: THREE.BufferGeometry;
  palmFrondsA: THREE.BufferGeometry;
  palmFrondsB: THREE.BufferGeometry;
  bananaWood: THREE.BufferGeometry;
  bananaCollar: THREE.BufferGeometry;
  bananaLeavesA: THREE.BufferGeometry;
  bananaLeavesB: THREE.BufferGeometry;
  bananaFingers: THREE.BufferGeometry;
  bananaBlossom: THREE.BufferGeometry;
  rockMain: THREE.DodecahedronGeometry;
  rockChip: THREE.DodecahedronGeometry;
  bushLeaves: THREE.BufferGeometry;
  bushFlowers: THREE.BufferGeometry;
  stickPile: THREE.BufferGeometry;
  bambooCulms: THREE.BufferGeometry;
  bambooTufts: THREE.BufferGeometry;
  grassTuft: THREE.BufferGeometry;
  crateBox: THREE.BoxGeometry;
  crateStraps: THREE.BufferGeometry;
  ruinPillar: THREE.BoxGeometry;
  dispose: () => void;
}

function buildPalmFrondGeometry(): THREE.BufferGeometry {
  // Extends horizontally outward along +Z (0..3.45m) with graceful arch & V-creased pinnate leaflets
  const parts: THREE.BufferGeometry[] = [];
  const frondLen = 3.45;
  const archY = (t: number) => Math.sin(t * Math.PI * 0.72) * 0.56 - t * t * 1.42;

  const rachis = new THREE.CylinderGeometry(0.014, 0.046, frondLen, 5, 8);
  rachis.rotateX(Math.PI / 2);
  rachis.translate(0, 0, frondLen * 0.5);
  const rPos = rachis.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const z = rPos.getZ(i);
    const t = Math.max(0, Math.min(1, z / frondLen));
    rPos.setY(i, rPos.getY(i) + archY(t));
  }
  rachis.computeVertexNormals();
  parts.push(rachis);

  // 14 pairs of swept pinnate leaflets radiating cleanly from both sides of the rachis
  for (let s = 0; s < 14; s++) {
    const frac = 0.14 + s * 0.06;
    const zPos = frac * frondLen;
    const yPos = archY(frac);
    const env = Math.sin(Math.min(1, (frac - 0.08) / 0.92) * Math.PI);
    const bladeLen = Math.max(0.24, env * 0.96);

    for (const side of [-1, 1]) {
      const leaflet = new THREE.PlaneGeometry(bladeLen, 0.115, 3, 1);
      // Orient plane flat-ish (facing up) extending sideways along +X before rotation
      leaflet.rotateX(-Math.PI / 2);
      const lPos = leaflet.attributes.position;
      for (let k = 0; k < lPos.count; k++) {
        const lx = lPos.getX(k);
        const normX = (lx + bladeLen * 0.5) / bladeLen;
        // Taper sharply to tip & droop outward smoothly
        lPos.setZ(k, lPos.getZ(k) * (1 - normX * 0.78));
        lPos.setY(k, lPos.getY(k) - normX * normX * 0.34 + normX * 0.06);
      }
      leaflet.translate((side * bladeLen) / 2, 0, 0);
      // Sweep leaflets forward toward frond tip (+Z)
      leaflet.rotateY(-side * 0.42);
      // Slight V-dihedral upward near base
      leaflet.rotateZ(side * 0.14);
      leaflet.translate(0, yPos, zPos);
      leaflet.computeVertexNormals();
      parts.push(leaflet);
    }
  }

  return mergeGeometries(parts, false) ?? new THREE.PlaneGeometry(0.8, 3.0);
}

function buildBananaLeafGeometry(): THREE.BufferGeometry {
  // Broad tropical paddle blade extending outward along +Z (0..2.38m) with narrow petiole + V-trough + arch
  const leafLen = 2.38;
  const geo = new THREE.PlaneGeometry(0.92, leafLen, 6, 10);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, leafLen * 0.5);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, z / leafLen));
    // Distinct 0.35m petiole stem widening into a lush rounded paddle blade
    const bladeT = Math.max(0, (t - 0.12) / 0.88);
    const widthProfile =
      t < 0.12
        ? 0.075
        : 0.075 + Math.sin(Math.pow(bladeT, 0.65) * Math.PI) * 0.98;
    const shapedX = x * widthProfile;
    // Center rib crease & graceful outward arch droop
    const vFold = Math.abs(shapedX) * 0.16;
    const arch = Math.sin(t * Math.PI * 0.78) * 0.44 - t * t * 0.88;
    pos.setX(i, shapedX);
    pos.setY(i, arch + vFold);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildBananaMidribGeometry(): THREE.BufferGeometry {
  // Curved central stalk/midrib matching buildBananaLeafGeometry (+Z 0..1.98m)
  const ribLen = 1.98;
  const geo = new THREE.CylinderGeometry(0.012, 0.036, ribLen, 5, 8);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, ribLen * 0.5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, z / 2.38));
    const arch = Math.sin(t * Math.PI * 0.78) * 0.44 - t * t * 0.88;
    pos.setY(i, pos.getY(i) + arch - 0.012);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildGrassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const bladeSpecs = [
    { rotY: 0.0, tilt: 0.28, h: 0.78, w: 0.16, offX: 0.0, offZ: 0.0 },
    { rotY: 1.25, tilt: 0.36, h: 0.68, w: 0.15, offX: 0.06, offZ: 0.03 },
    { rotY: 2.5, tilt: 0.34, h: 0.72, w: 0.15, offX: -0.05, offZ: 0.04 },
    { rotY: 3.75, tilt: 0.4, h: 0.62, w: 0.14, offX: -0.03, offZ: -0.06 },
    { rotY: 5.0, tilt: 0.31, h: 0.84, w: 0.16, offX: 0.04, offZ: -0.05 },
  ];

  for (const spec of bladeSpecs) {
    const b = new THREE.PlaneGeometry(spec.w, spec.h, 1, 4);
    b.translate(0, spec.h / 2, 0);
    const pos = b.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = y / spec.h;
      // Taper cleanly to a pointed tip & arch outward
      pos.setX(i, pos.getX(i) * (1 - t * 0.88));
      pos.setZ(i, t * t * spec.tilt);
    }
    b.rotateY(spec.rotY);
    b.translate(spec.offX, 0, spec.offZ);
    b.computeVertexNormals();
    blades.push(b);
  }

  return mergeGeometries(blades, false) ?? new THREE.PlaneGeometry(0.5, 0.7);
}

function transformClone(
  base: THREE.BufferGeometry,
  px: number,
  py: number,
  pz: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  const obj = new THREE.Object3D();
  obj.position.set(px, py, pz);
  obj.rotation.set(rx, ry, rz);
  obj.scale.set(sx, sy, sz);
  obj.updateMatrix();
  const g = base.clone();
  g.applyMatrix4(obj.matrix);
  return g;
}

function transformChildClone(
  base: THREE.BufferGeometry,
  parentPos: [number, number, number],
  parentRot: [number, number, number],
  childPos: [number, number, number],
  childRot: [number, number, number],
  childScale: [number, number, number],
): THREE.BufferGeometry {
  const parent = new THREE.Object3D();
  parent.position.set(parentPos[0], parentPos[1], parentPos[2]);
  parent.rotation.set(parentRot[0], parentRot[1], parentRot[2]);
  const child = new THREE.Object3D();
  child.position.set(childPos[0], childPos[1], childPos[2]);
  child.rotation.set(childRot[0], childRot[1], childRot[2]);
  child.scale.set(childScale[0], childScale[1], childScale[2]);
  parent.add(child);
  parent.updateMatrixWorld(true);
  const g = base.clone();
  g.applyMatrix4(child.matrixWorld);
  return g;
}

function mergeAndDispose(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false) ?? parts[0].clone();
  parts.forEach((p) => p.dispose());
  return merged;
}

export function createSharedGeometries(): SharedGeometries {
  const trunk = new THREE.CylinderGeometry(0.28, 0.52, 5.6, 8);
  trunk.translate(0, 2.8, 0);

  const root = new THREE.CylinderGeometry(0.12, 0.25, 1.45, 6);
  root.translate(0, 0.55, 0);

  const limb = new THREE.CylinderGeometry(0.11, 0.2, 2.4, 6);
  limb.translate(0, 1.2, 0);

  const canopyTop = new THREE.DodecahedronGeometry(2.2, 1);

  const palmBase = new THREE.CylinderGeometry(0.24, 0.38, 0.75, 8);
  palmBase.translate(0, 0.37, 0);

  const palmSeg = new THREE.CylinderGeometry(0.16, 0.21, 1.35, 8);
  palmSeg.translate(0, 0.67, 0);

  const palmCrownShaft = new THREE.CylinderGeometry(0.19, 0.15, 0.55, 8);
  palmCrownShaft.translate(0, 0.27, 0);

  const palmFrond = buildPalmFrondGeometry();

  const coconut = new THREE.SphereGeometry(0.19, 9, 8);
  coconut.scale(0.95, 1.15, 0.95);

  const bananaStem = new THREE.CylinderGeometry(0.13, 0.24, 2.25, 8);
  bananaStem.translate(0, 1.12, 0);
  const bananaLeaf = buildBananaLeafGeometry();
  const bananaMidrib = buildBananaMidribGeometry();
  const bananaFinger = new THREE.CylinderGeometry(0.034, 0.026, 0.28, 6);
  const bananaBlossomBase = new THREE.ConeGeometry(0.08, 0.24, 6);
  bananaBlossomBase.rotateX(Math.PI);

  const rockMain = new THREE.DodecahedronGeometry(0.78, 0);
  const rockChip = new THREE.DodecahedronGeometry(0.46, 0);

  const bushLeaf = new THREE.BoxGeometry(0.28, 0.03, 0.95);
  const flowerBud = new THREE.SphereGeometry(0.12, 6, 6);

  const stick = new THREE.CylinderGeometry(0.05, 0.07, 1.35, 5);
  const bambooSeg = new THREE.CylinderGeometry(0.09, 0.1, 4.6, 6);
  bambooSeg.translate(0, 2.3, 0);

  const grassTuft = buildGrassTuftGeometry();

  const crateBox = new THREE.BoxGeometry(0.88, 0.68, 0.88);
  const crateStrap = new THREE.BoxGeometry(0.92, 0.1, 0.92);
  const ruinPillar = new THREE.BoxGeometry(0.75, 2.4, 0.75);
  ruinPillar.translate(0, 1.2, 0);

  // Merge rainforest tree parts by material
  const treeWoodParts: THREE.BufferGeometry[] = [trunk.clone()];
  const treeCanopyDarkParts: THREE.BufferGeometry[] = [];
  const treeCanopyLushParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3 + 0.4;
    treeWoodParts.push(
      transformClone(
        root,
        Math.cos(angle) * 0.25,
        0,
        Math.sin(angle) * 0.25,
        -Math.sin(angle) * 0.55,
        0,
        Math.cos(angle) * 0.55,
      ),
    );
    const a = (i * Math.PI * 2) / 3;
    treeWoodParts.push(
      transformClone(limb, 0, 4.4, 0, Math.sin(a) * 0.65, 0, Math.cos(a) * 0.65),
    );
    const crownPart = transformClone(
      canopyTop,
      Math.cos(a) * 1.45,
      5.8 + (i % 2) * 0.6,
      Math.sin(a) * 1.45,
      0,
      0,
      0,
      1.08,
      0.72,
      1.08,
    );
    if (i % 2 === 0) treeCanopyDarkParts.push(crownPart);
    else treeCanopyLushParts.push(crownPart);
  }
  treeCanopyLushParts.push(transformClone(canopyTop, 0, 6.8, 0, 0, 0, 0, 1.3, 0.8, 1.3));
  const treeWood = mergeAndDispose(treeWoodParts);
  const treeCanopyDark = mergeAndDispose(treeCanopyDarkParts);
  const treeCanopyLush = mergeAndDispose(treeCanopyLushParts);
  const treeVines = mergeAndDispose([
    transformClone(stick, Math.cos(0.7) * 1.5, 4.4, Math.sin(0.7) * 1.5, 0, 0, 0, 0.45, 1.65, 0.45),
    transformClone(stick, Math.cos(3.1) * 1.5, 4.4, Math.sin(3.1) * 1.5, 0, 0, 0, 0.45, 1.65, 0.45),
  ]);

  // Merge palm tree parts by material
  const palmTrunkParts: THREE.BufferGeometry[] = [palmBase.clone()];
  let curY = 0.6;
  let curX = 0;
  for (let s = 0; s < 6; s++) {
    const taper = 1 - s * 0.08;
    const lean = -0.055 * (s + 1);
    palmTrunkParts.push(transformClone(palmSeg, curX, curY, 0, 0, 0, lean, taper, 1, taper));
    curY += Math.cos(lean) * 1.24;
    curX += -Math.sin(lean) * 1.24;
  }
  const palmTrunk = mergeAndDispose(palmTrunkParts);
  palmCrownShaft.translate(curX, curY - 0.1, 0);
  // Rotate around the crown base cleanly via child transform
  const palmCrownShaftPositioned = transformClone(
    new THREE.CylinderGeometry(0.19, 0.15, 0.55, 8).translate(0, 0.27, 0),
    curX,
    curY - 0.1,
    0,
    0,
    0,
    -0.25,
  );
  const palmCoconutParts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 5; c++) {
    const a = (c * Math.PI * 2) / 5 + 0.3;
    palmCoconutParts.push(
      transformClone(
        coconut,
        curX + Math.cos(a) * 0.24,
        curY - 0.02 + (c % 2) * 0.08,
        Math.sin(a) * 0.24,
      ),
    );
  }
  const palmCoconuts = mergeAndDispose(palmCoconutParts);

  const palmFrondsAParts: THREE.BufferGeometry[] = [];
  const palmFrondsBParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 11; f++) {
    const isUpper = f >= 6;
    const tierCount = isUpper ? 5 : 6;
    const idxInTier = isUpper ? f - 6 : f;
    const a = (idxInTier * Math.PI * 2) / tierCount + (isUpper ? 0.32 : 0.0);
    const pitchX = isUpper ? -0.34 - (idxInTier % 2) * 0.1 : 0.06 + (idxInTier % 2) * 0.09;
    const rollZ = ((f % 3) - 1) * 0.07;
    const fScale = isUpper ? 0.88 : 1.04;
    const frondGeo = transformChildClone(
      palmFrond,
      [curX, curY + (isUpper ? 0.38 : 0.26), 0],
      [0, a, 0],
      [0, 0, 0],
      [pitchX, 0, rollZ],
      [fScale, fScale, fScale],
    );
    if (f % 2 === 0) palmFrondsAParts.push(frondGeo);
    else palmFrondsBParts.push(frondGeo);
  }
  const palmFrondsA = mergeAndDispose(palmFrondsAParts);
  const palmFrondsB = mergeAndDispose(palmFrondsBParts);

  // Merge banana tree parts by material
  const bananaWoodParts: THREE.BufferGeometry[] = [
    bananaStem.clone(),
    transformChildClone(
      stick,
      [0.32, 1.96, 0.08],
      [0, 0, -0.22],
      [0, -0.36, 0],
      [0, 0, 0],
      [0.75, 0.56, 0.75],
    ),
  ];
  const bananaLeavesAParts: THREE.BufferGeometry[] = [];
  const bananaLeavesBParts: THREE.BufferGeometry[] = [];
  for (let l = 0; l < 9; l++) {
    const isInner = l >= 5;
    const tierCount = isInner ? 4 : 5;
    const idx = isInner ? l - 5 : l;
    const a = (idx * Math.PI * 2) / tierCount + (isInner ? 0.38 : 0.0);
    const parentY = isInner ? 2.26 : 2.08 + (idx % 2) * 0.06;
    const pitchX = isInner ? -0.34 - (idx % 2) * 0.1 : 0.06 + (idx % 2) * 0.12;
    const rollZ = ((l % 3) - 1) * 0.08;
    const sc = isInner ? 0.84 : 1.02;

    const leafGeo = transformChildClone(
      bananaLeaf,
      [0, parentY, 0],
      [0, a, 0],
      [0, 0, 0],
      [pitchX, 0, rollZ],
      [sc, sc, sc],
    );
    if (l % 2 === 0) bananaLeavesAParts.push(leafGeo);
    else bananaLeavesBParts.push(leafGeo);

    bananaWoodParts.push(
      transformChildClone(
        bananaMidrib,
        [0, parentY, 0],
        [0, a, 0],
        [0, 0, 0],
        [pitchX, 0, rollZ],
        [sc, sc, sc],
      ),
    );
  }
  const bananaWood = mergeAndDispose(bananaWoodParts);
  const bananaLeavesA = mergeAndDispose(bananaLeavesAParts);
  const bananaLeavesB = mergeAndDispose(bananaLeavesBParts);
  const bananaCollar = transformClone(
    new THREE.CylinderGeometry(0.19, 0.15, 0.55, 8).translate(0, 0.27, 0),
    0,
    1.98,
    0,
    0,
    0,
    0,
    0.95,
    1.05,
    0.95,
  );
  const bananaFingerParts: THREE.BufferGeometry[] = [];
  for (let tier = 0; tier < 3; tier++) {
    const yOff = -0.22 - tier * 0.18;
    const radius = 0.14 - tier * 0.025;
    for (let b = 0; b < 5; b++) {
      const ba = (b - 2) * 0.45;
      bananaFingerParts.push(
        transformChildClone(
          bananaFinger,
          [0.32, 1.96, 0.08],
          [0, 0, -0.22],
          [Math.sin(ba) * radius, yOff, Math.cos(ba) * radius],
          [-0.55, 0, Math.sin(ba) * 0.35],
          [1, 1, 1],
        ),
      );
    }
  }
  const bananaFingers = mergeAndDispose(bananaFingerParts);
  const bananaBlossom = transformChildClone(
    bananaBlossomBase,
    [0.32, 1.96, 0.08],
    [0, 0, -0.22],
    [0, -0.84, 0],
    [0, 0, 0],
    [1, 1, 1],
  );

  // Merge bush, stick_pile, bamboo, and crate straps
  const bushLeavesParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    bushLeavesParts.push(
      transformClone(
        bushLeaf,
        Math.cos(a) * 0.32,
        0.35,
        Math.sin(a) * 0.32,
        0.55,
        -a + Math.PI / 2,
        0,
      ),
    );
  }
  const bushLeaves = mergeAndDispose(bushLeavesParts);
  const bushFlowers = mergeAndDispose([
    transformClone(flowerBud, 0.08, 0.58, 0.06),
    transformClone(flowerBud, -0.1, 0.52, -0.05),
  ]);

  const stickPileParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    stickPileParts.push(
      transformClone(
        stick,
        (i - 1.5) * 0.14,
        0.08 + (i % 2) * 0.06,
        (i % 2) * 0.1,
        0,
        i * 0.55,
        Math.PI / 2 + (i - 1.5) * 0.12,
      ),
    );
  }
  const stickPile = mergeAndDispose(stickPileParts);

  const bambooCulmParts: THREE.BufferGeometry[] = [];
  const bambooTuftParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const scaleY = 0.82 + (i % 3) * 0.18;
    bambooCulmParts.push(
      transformClone(
        bambooSeg,
        Math.cos(a) * 0.28,
        0,
        Math.sin(a) * 0.28,
        0,
        0,
        ((i % 2) - 0.5) * 0.12,
        1,
        scaleY,
        1,
      ),
    );
    bambooTuftParts.push(
      transformClone(bushLeaf, Math.cos(a) * 0.35, 3.9 * scaleY, Math.sin(a) * 0.35, 0.4, a, 0),
    );
  }
  const bambooCulms = mergeAndDispose(bambooCulmParts);
  const bambooTufts = mergeAndDispose(bambooTuftParts);

  const crateStraps = mergeAndDispose([
    transformClone(crateStrap, 0, 0.56, 0),
    transformClone(crateStrap, 0, 0.12, 0),
  ]);

  // Dispose intermediate single-part templates that were merged into final shared buffers
  [
    trunk,
    root,
    limb,
    canopyTop,
    palmBase,
    palmSeg,
    palmCrownShaft,
    palmFrond,
    coconut,
    bananaStem,
    bananaLeaf,
    bananaMidrib,
    bananaFinger,
    bananaBlossomBase,
    bushLeaf,
    flowerBud,
    stick,
    bambooSeg,
    crateStrap,
  ].forEach((g) => g.dispose());

  const all: THREE.BufferGeometry[] = [
    treeWood,
    treeCanopyDark,
    treeCanopyLush,
    treeVines,
    palmTrunk,
    palmCrownShaftPositioned,
    palmCoconuts,
    palmFrondsA,
    palmFrondsB,
    bananaWood,
    bananaCollar,
    bananaLeavesA,
    bananaLeavesB,
    bananaFingers,
    bananaBlossom,
    rockMain,
    rockChip,
    bushLeaves,
    bushFlowers,
    stickPile,
    bambooCulms,
    bambooTufts,
    grassTuft,
    crateBox,
    crateStraps,
    ruinPillar,
  ];

  return {
    treeWood,
    treeCanopyDark,
    treeCanopyLush,
    treeVines,
    palmTrunk,
    palmCrownShaft: palmCrownShaftPositioned as THREE.CylinderGeometry,
    palmCoconuts,
    palmFrondsA,
    palmFrondsB,
    bananaWood,
    bananaCollar,
    bananaLeavesA,
    bananaLeavesB,
    bananaFingers,
    bananaBlossom,
    rockMain,
    rockChip,
    bushLeaves,
    bushFlowers,
    stickPile,
    bambooCulms,
    bambooTufts,
    grassTuft,
    crateBox,
    crateStraps,
    ruinPillar,
    dispose: () => all.forEach((g) => g.dispose()),
  };
}

export function buildNodeGroup(
  node: WorldNode,
  geos: SharedGeometries,
  mats: ProceduralMaterials,
  isSoftwareGl: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(node.x, node.y, node.z);
  group.rotation.y = node.rotY;
  group.scale.setScalar(node.scale);
  group.userData = { nodeId: node.id, kind: node.kind };

  const enableShadow = !isSoftwareGl;

  if (node.kind === 'tree') {
    const wood = new THREE.Mesh(geos.treeWood, mats.bark);
    wood.castShadow = enableShadow;
    wood.receiveShadow = true;

    const canopyDark = new THREE.Mesh(geos.treeCanopyDark, mats.foliageDark);
    canopyDark.castShadow = enableShadow;
    canopyDark.receiveShadow = true;

    const canopyLush = new THREE.Mesh(geos.treeCanopyLush, mats.foliageLush);
    canopyLush.castShadow = enableShadow;
    canopyLush.receiveShadow = true;

    const vines = new THREE.Mesh(geos.treeVines, mats.fern);
    group.add(wood, canopyDark, canopyLush, vines);
  } else if (node.kind === 'palm') {
    const trunk = new THREE.Mesh(geos.palmTrunk, mats.palmBark);
    trunk.castShadow = enableShadow;
    trunk.receiveShadow = true;

    const crownShaft = new THREE.Mesh(geos.palmCrownShaft, mats.bamboo);
    const coconuts = new THREE.Mesh(geos.palmCoconuts, mats.coconut);

    const frondsA = new THREE.Mesh(geos.palmFrondsA, mats.palmFrond);
    frondsA.castShadow = enableShadow;
    frondsA.receiveShadow = true;

    const frondsB = new THREE.Mesh(geos.palmFrondsB, mats.bananaLeaf);
    frondsB.castShadow = enableShadow;
    frondsB.receiveShadow = true;

    group.add(trunk, crownShaft, coconuts, frondsA, frondsB);
  } else if (node.kind === 'banana') {
    const wood = new THREE.Mesh(geos.bananaWood, mats.bamboo);
    wood.castShadow = enableShadow;
    wood.receiveShadow = true;

    const collar = new THREE.Mesh(geos.bananaCollar, mats.bananaLeaf);
    const leavesA = new THREE.Mesh(geos.bananaLeavesA, mats.bananaLeaf);
    leavesA.castShadow = enableShadow;
    leavesA.receiveShadow = true;

    const leavesB = new THREE.Mesh(geos.bananaLeavesB, mats.palmFrond);
    leavesB.castShadow = enableShadow;
    leavesB.receiveShadow = true;

    const fingers = new THREE.Mesh(geos.bananaFingers, mats.bananaFruit);
    const blossom = new THREE.Mesh(geos.bananaBlossom, mats.bananaBract);

    group.add(wood, collar, leavesA, leavesB, fingers, blossom);
  } else if (node.kind === 'rock') {
    const main = new THREE.Mesh(geos.rockMain, mats.rock);
    main.position.set(0, 0.42, 0);
    main.scale.set(1.2, 0.85, 1.0);
    main.castShadow = enableShadow;
    main.receiveShadow = true;

    const chip1 = new THREE.Mesh(geos.rockChip, mats.flint);
    chip1.position.set(0.58, 0.25, 0.32);
    chip1.rotation.set(0.4, 0.8, 0.2);

    const chip2 = new THREE.Mesh(geos.rockChip, mats.rock);
    chip2.position.set(-0.5, 0.22, -0.35);
    chip2.rotation.set(0.2, 1.5, 0.4);
    group.add(main, chip1, chip2);
  } else if (node.kind === 'bush') {
    const leaves = new THREE.Mesh(geos.bushLeaves, mats.foliageLush);
    const flowers = new THREE.Mesh(geos.bushFlowers, mats.herbFlower);
    group.add(leaves, flowers);
  } else if (node.kind === 'stick_pile') {
    const pile = new THREE.Mesh(geos.stickPile, mats.bark);
    group.add(pile);
  } else if (node.kind === 'stone_pile') {
    const offsets: Array<[number, number, number, number]> = [
      [-0.22, 0.12, 0.14, 0.36],
      [0.18, 0.1, -0.1, 0.31],
      [0.02, 0.14, 0.22, 0.28],
    ];
    offsets.forEach(([ox, oy, oz, sc], idx) => {
      const pebble = new THREE.Mesh(geos.rockChip, idx % 2 === 0 ? mats.rock : mats.flint);
      pebble.position.set(ox, oy, oz);
      pebble.scale.set(sc * 1.15, sc * 0.72, sc);
      pebble.rotation.set(idx * 0.6, idx * 1.1, 0.2);
      group.add(pebble);
    });
  } else if (node.kind === 'bamboo') {
    const culms = new THREE.Mesh(geos.bambooCulms, mats.bamboo);
    culms.castShadow = enableShadow;
    const tufts = new THREE.Mesh(geos.bambooTufts, mats.foliageLush);
    group.add(culms, tufts);
  } else if (node.kind === 'ruin_crate') {
    const pillar = new THREE.Mesh(geos.ruinPillar, mats.rock);
    pillar.position.set(-1.1, 0, -0.6);
    pillar.rotation.z = 0.14;
    pillar.castShadow = enableShadow;

    const crate = new THREE.Mesh(geos.crateBox, mats.crateWood);
    crate.position.set(0, 0.34, 0);
    crate.castShadow = enableShadow;

    const straps = new THREE.Mesh(geos.crateStraps, mats.crateIron);
    group.add(pillar, crate, straps);
  }

  return group;
}

export function buildStructureGroup(
  st: WorldStructure,
  mats: ProceduralMaterials,
  isSoftwareGl: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(st.x, st.y, st.z);
  group.rotation.y = st.rotY;
  group.userData = { structureId: st.id, kind: st.kind };
  const enableShadow = !isSoftwareGl;

  if (st.kind === 'campfire') {
    const stoneGeo = new THREE.DodecahedronGeometry(0.18, 0);
    for (let i = 0; i < 7; i++) {
      const a = (i * Math.PI * 2) / 7;
      const stone = new THREE.Mesh(stoneGeo, mats.rock);
      stone.position.set(Math.cos(a) * 0.55, 0.12, Math.sin(a) * 0.55);
      stone.scale.set(1.2, 0.75, 1.0);
      group.add(stone);
    }
    const logGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.9, 6);
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(logGeo, mats.bark);
      log.position.set(0, 0.16, 0);
      log.rotation.z = Math.PI / 2 - 0.25;
      log.rotation.y = (i * Math.PI) / 4;
      group.add(log);
    }
    const emberMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.08, 8), mats.ember);
    emberMesh.position.y = 0.08;
    emberMesh.name = 'ember';
    group.add(emberMesh);

    const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 7), mats.flame);
    flameMesh.position.y = 0.42;
    flameMesh.name = 'flame';
    flameMesh.visible = st.fuel > 0;
    group.add(flameMesh);

    const meatMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.12, 0.18),
      new THREE.MeshStandardMaterial({ color: st.hasCookedMeat ? 0x6f3e21 : 0xb5443a, roughness: 0.65 }),
    );
    meatMesh.position.set(0, 0.34, 0);
    meatMesh.name = 'meat';
    meatMesh.visible = st.hasRawMeat || st.hasCookedMeat;
    group.add(meatMesh);

    const fireLight = new THREE.PointLight(0xff8a33, st.fuel > 0 ? 4.2 : 0, 16, 1.7);
    fireLight.position.set(0, 0.8, 0);
    fireLight.name = 'fireLight';
    group.add(fireLight);
  } else if (st.kind === 'shelter') {
    const postGeo = new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6);
    const corners: Array<[number, number]> = [
      [-1.15, -1.15],
      [1.15, -1.15],
      [-1.15, 1.15],
      [1.15, 1.15],
    ];
    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(postGeo, mats.bark);
      post.position.set(cx, 1.05, cz);
      post.castShadow = !isSoftwareGl;
      group.add(post);
    }
    const roofGeo = new THREE.PlaneGeometry(2.8, 1.75);
    const roofL = new THREE.Mesh(roofGeo, mats.thatch);
    roofL.position.set(0, 2.25, -0.68);
    roofL.rotation.x = Math.PI / 2 - 0.45;
    roofL.castShadow = !isSoftwareGl;
    const roofR = new THREE.Mesh(roofGeo, mats.thatch);
    roofR.position.set(0, 2.25, 0.68);
    roofR.rotation.x = -Math.PI / 2 + 0.45;
    roofR.castShadow = !isSoftwareGl;
    group.add(roofL, roofR);

    const matMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 1.1), mats.palmFrond);
    matMesh.position.set(0, 0.05, 0);
    group.add(matMesh);
  } else if (st.kind === 'water_collector') {
    const legGeo = new THREE.CylinderGeometry(0.05, 0.06, 1.65, 6);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const leg = new THREE.Mesh(legGeo, mats.bamboo);
      leg.position.set(Math.cos(a) * 0.4, 0.78, Math.sin(a) * 0.4);
      leg.rotation.z = Math.cos(a) * 0.25;
      leg.rotation.x = -Math.sin(a) * 0.25;
      group.add(leg);
    }
    const funnel = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.55, 6, 1, true), mats.palmFrond);
    funnel.position.y = 1.35;
    funnel.rotation.x = Math.PI;
    group.add(funnel);

    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.26, 8), mats.coconut);
    basin.position.y = 0.2;
    group.add(basin);

    const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12), mats.water);
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.y = 0.24 + (st.waterLevel / 100) * 0.08;
    waterDisc.visible = st.waterLevel >= 10;
    waterDisc.name = 'waterDisc';
    group.add(waterDisc);
  }

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = enableShadow;
      obj.receiveShadow = true;
    }
  });
  return group;
}

export function buildBoatGroup(
  boat: WorldBoat,
  mats: ProceduralMaterials,
  isSoftwareGl: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(boat.x, boat.y, boat.z);
  group.rotation.y = boat.yaw;
  group.userData = { boatId: boat.id };

  // Dugout outrigger canoe (~3.8m long, 2 seats + starboard outrigger)
  const hullBody = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.36, 2.55), mats.boatWood);
  hullBody.position.set(0, 0.18, 0);
  group.add(hullBody);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 2.35), mats.boatTrim);
  deck.position.set(0, 0.35, 0);
  group.add(deck);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.15, 4), mats.boatWood);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(0.95, 1.0, 0.42);
  bow.position.set(0, 0.24, -1.78);
  group.add(bow);

  const stern = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.9, 4), mats.boatWood);
  stern.rotation.x = Math.PI / 2;
  stern.rotation.y = Math.PI / 4;
  stern.scale.set(0.95, 1.0, 0.42);
  stern.position.set(0, 0.24, 1.68);
  group.add(stern);

  // Port & Starboard gunwale rails
  const railGeo = new THREE.BoxGeometry(0.09, 0.14, 2.58);
  const railL = new THREE.Mesh(railGeo, mats.boatTrim);
  railL.position.set(-0.5, 0.42, 0);
  const railR = new THREE.Mesh(railGeo, mats.boatTrim);
  railR.position.set(0.5, 0.42, 0);
  group.add(railL, railR);

  // Two distinct benches: Seat 0 (Driver forward) & Seat 1 (Passenger aft)
  const seatGeo = new THREE.BoxGeometry(0.9, 0.08, 0.36);
  const driverSeat = new THREE.Mesh(seatGeo, mats.crateWood);
  driverSeat.position.set(0, 0.42, -0.58);
  driverSeat.name = 'driverSeat';
  const passengerSeat = new THREE.Mesh(seatGeo, mats.crateWood);
  passengerSeat.position.set(0, 0.42, 0.65);
  passengerSeat.name = 'passengerSeat';
  group.add(driverSeat, passengerSeat);

  // Bamboo outrigger cross-booms (iako) + pontoon float (ama)
  const boomGeo = new THREE.CylinderGeometry(0.045, 0.05, 1.55, 6);
  boomGeo.rotateZ(Math.PI / 2);
  const boomF = new THREE.Mesh(boomGeo, mats.bamboo);
  boomF.position.set(0.75, 0.46, -0.68);
  const boomB = new THREE.Mesh(boomGeo, mats.bamboo);
  boomB.position.set(0.75, 0.46, 0.68);
  const ama = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.35, 8), mats.bamboo);
  ama.rotation.x = Math.PI / 2;
  ama.position.set(1.42, 0.14, 0);
  group.add(boomF, boomB, ama);

  // Wooden paddle mounted on port side (animated when moving)
  const paddleGroup = new THREE.Group();
  paddleGroup.position.set(-0.66, 0.48, -0.45);
  paddleGroup.name = 'paddle';
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 1.45, 6), mats.boatWood);
  shaft.rotation.x = 0.65;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.03), mats.crateWood);
  blade.position.set(0, -0.55, 0.42);
  blade.rotation.x = 0.65;
  paddleGroup.add(shaft, blade);
  group.add(paddleGroup);

  const enableShadow = !isSoftwareGl;
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = enableShadow;
      obj.receiveShadow = true;
    }
  });
  return group;
}

export function buildWildlifeGroup(kind: WildlifeKind, mats: ProceduralMaterials, isSoftwareGl = false): THREE.Group {
  const group = new THREE.Group();

  if (kind === 'caiman') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 1.45), mats.caimanSkin);
    body.position.y = 0.22;
    group.add(body);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.65), mats.caimanSkin);
    snout.position.set(0, 0.2, 1.0);
    group.add(snout);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.1, 5), mats.caimanSkin);
    tail.rotation.x = -Math.PI / 2;
    tail.position.set(0, 0.18, -1.2);
    group.add(tail);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfcc419 });
    const eyeGeo = new THREE.SphereGeometry(0.035, 5, 5);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.1, 0.3, 0.8);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.1, 0.3, 0.8);
    group.add(eyeL, eyeR);

    const legGeo = new THREE.BoxGeometry(0.12, 0.22, 0.14);
    const legOffsets: Array<[number, number]> = [
      [-0.28, 0.45],
      [0.28, 0.45],
      [-0.28, -0.45],
      [0.28, -0.45],
    ];
    legOffsets.forEach(([lx, lz], idx) => {
      const leg = new THREE.Mesh(legGeo, mats.caimanSkin);
      leg.position.set(lx, 0.11, lz);
      leg.name = `leg_${idx}`;
      group.add(leg);
    });
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = !isSoftwareGl;
        obj.receiveShadow = true;
      }
    });
    return group;
  }

  const isJaguar = kind === 'jaguar';
  const coatMat = isJaguar ? mats.jaguarCoat : mats.boarCoat;

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(isJaguar ? 0.54 : 0.6, isJaguar ? 0.48 : 0.52, isJaguar ? 1.35 : 1.05),
    coatMat,
  );
  torso.position.y = isJaguar ? 0.62 : 0.52;
  group.add(torso);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(isJaguar ? 0.38 : 0.4, isJaguar ? 0.34 : 0.38, isJaguar ? 0.44 : 0.46),
    coatMat,
  );
  head.position.set(0, isJaguar ? 0.72 : 0.54, isJaguar ? 0.8 : 0.68);
  group.add(head);

  if (isJaguar) {
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.85, 6), coatMat);
    tail.position.set(0, 0.66, -0.95);
    tail.rotation.x = -0.95;
    group.add(tail);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd43b });
    const eyeGeo = new THREE.SphereGeometry(0.04, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.11, 0.77, 1.01);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.11, 0.77, 1.01);
    group.add(eyeL, eyeR);
  } else {
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.22, 6), mats.boarCoat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.47, 0.96);
    group.add(snout);

    const tuskGeo = new THREE.ConeGeometry(0.035, 0.18, 5);
    const tuskL = new THREE.Mesh(tuskGeo, mats.tusk);
    tuskL.position.set(-0.11, 0.48, 0.94);
    tuskL.rotation.x = 0.6;
    const tuskR = new THREE.Mesh(tuskGeo, mats.tusk);
    tuskR.position.set(0.11, 0.48, 0.94);
    tuskR.rotation.x = 0.6;
    group.add(tuskL, tuskR);
  }

  const legGeo = new THREE.CylinderGeometry(0.07, 0.06, isJaguar ? 0.5 : 0.38, 6);
  const legOffsets: Array<[number, number]> = [
    [-0.2, 0.36],
    [0.2, 0.36],
    [-0.2, -0.36],
    [0.2, -0.36],
  ];
  legOffsets.forEach(([lx, lz], idx) => {
    const leg = new THREE.Mesh(legGeo, coatMat);
    leg.position.set(lx, isJaguar ? 0.25 : 0.19, lz);
    leg.name = `leg_${idx}`;
    group.add(leg);
  });

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = !isSoftwareGl;
      obj.receiveShadow = true;
    }
  });
  return group;
}

function drawPlayerBadge(
  canvas: HTMLCanvasElement,
  name: string,
  colorHex: string,
  isAlly: boolean,
  hp: number,
  isAdmin = false,
  isSleeping = false,
  godMode = false,
): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = isSleeping
    ? 'rgba(20, 22, 34, 0.86)'
    : isAlly
      ? 'rgba(13, 46, 28, 0.88)'
      : 'rgba(14, 18, 15, 0.82)';
  ctx.beginPath();
  ctx.roundRect(10, 6, 236, 50, 10);
  ctx.fill();

  ctx.strokeStyle = isSleeping
    ? '#8e9aaf'
    : godMode
      ? '#4cc9f0'
      : isAdmin
        ? '#ffd166'
        : isAlly
          ? '#51cf66'
          : colorHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = isSleeping
    ? '#ced4da'
    : godMode
      ? '#99e9f2'
      : isAdmin
        ? '#ffd166'
        : isAlly
          ? '#b2f2bb'
          : '#f1efe7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const prefix = isSleeping
    ? 'SLEEP · '
    : godMode
      ? 'GOD · '
      : isAdmin
        ? 'ADMIN · '
        : isAlly
          ? 'ALLY · '
          : '';
  const label = `${prefix}${name.slice(0, prefix ? 11 : 16)}`;
  ctx.fillText(label, 128, 25);

  // Mini HP bar inside floating badge
  const pct = Math.max(0, Math.min(1, hp / 100));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(28, 43, 200, 6);
  ctx.fillStyle = isSleeping ? '#748ffc' : isAlly ? '#51cf66' : '#e07a5f';
  ctx.fillRect(28, 43, 200 * pct, 6);
}

export function buildRemotePlayerGroup(
  name: string,
  colorHex: string,
  isAlly: boolean,
  hp: number,
  isAdmin = false,
  isSoftwareGl = false,
  isSleeping = false,
  godMode = false,
): THREE.Group {
  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  bodyRoot.name = 'bodyRoot';
  group.add(bodyRoot);

  const shirtMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x3a4035, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a77e, roughness: 0.68 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x6b5c43, roughness: 0.8 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.32), shirtMat);
  torso.position.y = 1.05;
  bodyRoot.add(torso);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.22), hatMat);
  pack.position.set(0, 1.08, -0.24);
  bodyRoot.add(pack);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), skinMat);
  head.position.y = 1.62;
  bodyRoot.add(head);

  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.04, 10), hatMat);
  hatBrim.position.y = 1.79;
  const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.16, 8), hatMat);
  hatCrown.position.y = 1.88;
  bodyRoot.add(hatBrim, hatCrown);

  const legGeo = new THREE.BoxGeometry(0.2, 0.68, 0.22);
  const legL = new THREE.Mesh(legGeo, pantsMat);
  legL.position.set(-0.14, 0.34, 0);
  legL.name = 'legL';
  const legR = new THREE.Mesh(legGeo, pantsMat);
  legR.position.set(0.14, 0.34, 0);
  legR.name = 'legR';
  bodyRoot.add(legL, legR);

  const armGeo = new THREE.BoxGeometry(0.16, 0.62, 0.18);
  const armL = new THREE.Mesh(armGeo, shirtMat);
  armL.position.set(-0.38, 1.05, 0);
  armL.name = 'armL';
  const armR = new THREE.Mesh(armGeo, shirtMat);
  armR.position.set(0.38, 1.05, 0);
  armR.name = 'armR';
  bodyRoot.add(armL, armR);

  // Held tool visual attached to armR
  const toolRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5),
    new THREE.MeshStandardMaterial({ color: 0x6f5a44, roughness: 0.8 }),
  );
  toolRod.rotation.x = Math.PI / 2;
  toolRod.position.set(0, -0.25, 0.35);
  toolRod.name = 'heldTool';
  toolRod.visible = false;
  armR.add(toolRod);

  bodyRoot.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = !isSoftwareGl;
      obj.receiveShadow = true;
    }
  });

  if (isSleeping) {
    bodyRoot.rotation.x = -Math.PI / 2;
    bodyRoot.position.set(0, 0.28, -0.65);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  drawPlayerBadge(canvas, name, colorHex, isAlly, hp, isAdmin, isSleeping, godMode);

  const labelTex = new THREE.CanvasTexture(canvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: true }),
  );
  sprite.position.set(0, isSleeping ? 1.15 : 2.34, 0);
  sprite.scale.set(1.75, 0.44, 1);
  sprite.name = 'badgeSprite';
  sprite.userData = {
    canvas,
    tex: labelTex,
    lastAlly: isAlly,
    lastHp: hp,
    lastAdmin: isAdmin,
    lastSleeping: isSleeping,
    lastGodMode: godMode,
  };
  group.add(sprite);

  return group;
}

export function updateRemotePlayerVisuals(
  group: THREE.Group,
  name: string,
  colorHex: string,
  isAlly: boolean,
  hp: number,
  heldItem: ItemId | null,
  isAdmin = false,
  isSleeping = false,
  godMode = false,
): void {
  const bodyRoot = group.getObjectByName('bodyRoot');
  if (bodyRoot) {
    if (isSleeping) {
      bodyRoot.rotation.x = -Math.PI / 2;
      bodyRoot.position.set(0, 0.28, -0.65);
    } else {
      bodyRoot.rotation.x = 0;
      bodyRoot.position.set(0, 0, 0);
    }
  }
  const sprite = group.getObjectByName('badgeSprite') as THREE.Sprite | undefined;
  if (sprite) {
    sprite.position.set(0, isSleeping ? 1.15 : 2.34, 0);
    const ud = sprite.userData as {
      canvas: HTMLCanvasElement;
      tex: THREE.CanvasTexture;
      lastAlly: boolean;
      lastHp: number;
      lastAdmin?: boolean;
      lastSleeping?: boolean;
      lastGodMode?: boolean;
    };
    if (
      ud.lastAlly !== isAlly ||
      ud.lastAdmin !== isAdmin ||
      ud.lastSleeping !== isSleeping ||
      ud.lastGodMode !== godMode ||
      Math.abs(ud.lastHp - hp) >= 4
    ) {
      ud.lastAlly = isAlly;
      ud.lastAdmin = isAdmin;
      ud.lastSleeping = isSleeping;
      ud.lastGodMode = godMode;
      ud.lastHp = hp;
      drawPlayerBadge(ud.canvas, name, colorHex, isAlly, hp, isAdmin, isSleeping, godMode);
      ud.tex.needsUpdate = true;
    }
  }
  const tool = group.getObjectByName('heldTool');
  if (tool) {
    tool.visible = Boolean(heldItem) && !isSleeping;
  }
}

export interface TerrainChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh | null;
  fernInstanced: THREE.InstancedMesh | null;
  nodeMeshes: Map<string, THREE.Group>;
  nodes: WorldNode[];
}

export function buildTerrainChunk(
  cx: number,
  cz: number,
  seed: number,
  nodes: WorldNode[],
  depletedSet: Set<string>,
  geos: SharedGeometries,
  mats: ProceduralMaterials,
  isSoftwareGl: boolean,
  options?: { grassMax?: number; enableShadows?: boolean },
): TerrainChunk {
  const group = new THREE.Group();
  const segs = 16;
  const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const minX = cx * CHUNK_SIZE;
  const minZ = cz * CHUNK_SIZE;
  const centerX = minX + CHUNK_SIZE / 2;
  const centerZ = minZ + CHUNK_SIZE / 2;

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  let hasWater = false;

  for (let i = 0; i < pos.count; i++) {
    const wx = centerX + pos.getX(i);
    const wz = centerZ + pos.getZ(i);
    const h = getTerrainHeight(wx, wz, seed);
    pos.setY(i, h);

    const biome = getBiomeAt(wx, wz, seed);
    if (h < WATER_LEVEL - 0.55) {
      hasWater = true;
      c.setHex(0x28564f); // Deep ocean seabed
    } else if (h < WATER_LEVEL + 0.06) {
      hasWater = true;
      c.setHex(0x6e9d82); // Shallow turquoise lagoon shelf
    } else if (h < WATER_LEVEL + 0.65) {
      c.setHex(0xd4c392); // Bright tropical coral sand beach
    } else if (h < WATER_LEVEL + 1.25) {
      c.setHex(0x5b763d); // Coastal palm turf
    } else if (biome === 'highland' || h > 8.2) {
      c.setHex(0x5c6654); // Highland mossy rock ridge
    } else if (biome === 'bamboo_basin') {
      c.setHex(0x417230); // Bamboo jungle loam
    } else {
      c.setHex(0x325b2a); // Deep Amazonian canopy floor
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const useShadows = !isSoftwareGl && (options?.enableShadows ?? true);

  const terrainMesh = new THREE.Mesh(geo, mats.terrain);
  terrainMesh.position.set(centerX, 0, centerZ);
  terrainMesh.receiveShadow = useShadows;
  group.add(terrainMesh);

  let waterMesh: THREE.Mesh | null = null;
  if (hasWater) {
    const waterGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, 6, 6);
    waterGeo.rotateX(-Math.PI / 2);
    waterMesh = new THREE.Mesh(waterGeo, mats.water);
    waterMesh.position.set(centerX, WATER_LEVEL, centerZ);
    waterMesh.receiveShadow = useShadows;
    group.add(waterMesh);
  }

  const rng = createSeededRng((cx * 9187) ^ (cz * 4999) ^ seed);
  const grassMax = Math.max(8, Math.min(72, options?.grassMax ?? 38));
  const grassInstanced = new THREE.InstancedMesh(geos.grassTuft, mats.fern, grassMax);
  grassInstanced.castShadow = false; // Huge GPU optimization with zero visual loss
  grassInstanced.receiveShadow = useShadows;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let grassCount = 0;

  for (let i = 0; i < grassMax; i++) {
    const fx = minX + rng() * CHUNK_SIZE;
    const fz = minZ + rng() * CHUNK_SIZE;
    const fy = getTerrainHeight(fx, fz, seed);
    if (fy < WATER_LEVEL + 0.35) continue;

    dummy.position.set(fx, fy - 0.04, fz);
    dummy.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, (rng() - 0.5) * 0.2);
    const sc = 0.72 + rng() * 0.65;
    dummy.scale.set(sc, sc * (0.85 + rng() * 0.35), sc);
    dummy.updateMatrix();

    grassInstanced.setMatrixAt(grassCount, dummy.matrix);
    tint.setHSL(0.26 + (rng() - 0.5) * 0.06, 0.46, 0.31 + rng() * 0.16);
    grassInstanced.setColorAt(grassCount, tint);
    grassCount++;
  }
  grassInstanced.count = grassCount;
  grassInstanced.instanceMatrix.needsUpdate = true;
  if (grassInstanced.instanceColor) grassInstanced.instanceColor.needsUpdate = true;
  grassInstanced.computeBoundingSphere();
  if (grassCount > 0) {
    group.add(grassInstanced);
  }

  const nodeMeshes = new Map<string, THREE.Group>();
  for (const node of nodes) {
    if (depletedSet.has(node.id)) continue;
    const mesh = buildNodeGroup(node, geos, mats, !useShadows);
    nodeMeshes.set(node.id, mesh);
    group.add(mesh);
  }

  return {
    key: `${cx}_${cz}`,
    cx,
    cz,
    group,
    terrainMesh,
    waterMesh,
    fernInstanced: grassCount > 0 ? grassInstanced : null,
    nodeMeshes,
    nodes,
  };
}

export function disposeTerrainChunk(chunk: TerrainChunk): void {
  chunk.terrainMesh.geometry.dispose();
  if (chunk.waterMesh) {
    chunk.waterMesh.geometry.dispose();
  }
  if (chunk.fernInstanced) {
    chunk.fernInstanced.dispose();
  }
}

export function getNodeYield(kind: NodeKind, tool: string | null): Array<{ itemId: ItemId; count: number }> {
  const hasAxe = tool === 'stone_axe';
  switch (kind) {
    case 'tree':
      return [
        { itemId: 'stick', count: hasAxe ? 3 : 2 },
        { itemId: 'long_stick', count: hasAxe ? 2 : 1 },
        { itemId: 'resin', count: 1 },
      ];
    case 'palm':
      return [
        { itemId: 'palm_leaf', count: hasAxe ? 3 : 2 },
        { itemId: 'coconut', count: 2 },
      ];
    case 'banana':
      return [
        { itemId: 'banana', count: 2 },
        { itemId: 'palm_leaf', count: 1 },
      ];
    case 'rock':
      return [{ itemId: 'stone', count: hasAxe ? 3 : 2 }];
    case 'bush':
      return [
        { itemId: 'fiber', count: 2 },
        { itemId: 'herb_leaf', count: 1 },
      ];
    case 'stick_pile':
      return [
        { itemId: 'stick', count: 2 },
        { itemId: 'long_stick', count: 1 },
      ];
    case 'stone_pile':
      return [{ itemId: 'stone', count: 2 }];
    case 'bamboo':
      return [
        { itemId: 'long_stick', count: 2 },
        { itemId: 'fiber', count: 1 },
      ];
    case 'ruin_crate':
      return [
        { itemId: 'fiber', count: 3 },
        { itemId: 'herb_leaf', count: 2 },
        { itemId: 'resin', count: 2 },
        { itemId: 'stone', count: 2 },
        { itemId: 'stone_blade', count: 1 },
      ];
  }
}
