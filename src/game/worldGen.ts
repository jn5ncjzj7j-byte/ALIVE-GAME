import * as THREE from 'three';
import {
  CHUNK_SIZE,
  ItemId,
  NodeKind,
  WATER_LEVEL,
  WildlifeKind,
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
      ctx.fillStyle = '#cdd0be';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2200; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        const r = 1 + Math.random() * 4.5;
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(84,110,64,0.18)' : 'rgba(60,50,35,0.16)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    7,
    maxAniso,
  );

  const barkTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#5c4632';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 120; i++) {
        const x = Math.random() * s;
        const w = 2 + Math.random() * 4;
        ctx.fillStyle = Math.random() > 0.5 ? '#412f20' : '#745b42';
        ctx.fillRect(x, 0, w, s);
      }
    },
    2,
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
    128,
    (ctx, s) => {
      ctx.fillStyle = '#256b60';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 160; i++) {
        const x = Math.random() * s;
        const y = Math.random() * s;
        ctx.fillStyle = 'rgba(130, 215, 200, 0.14)';
        ctx.fillRect(x, y, 8 + Math.random() * 14, 1.5);
      }
    },
    4,
    maxAniso,
  );

  const textures = [groundTex, barkTex, jaguarTex, waterTex];

  const terrain = new THREE.MeshStandardMaterial({
    map: groundTex,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });

  const water = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: 0x327d71,
    roughness: 0.14,
    metalness: 0.22,
    transparent: true,
    opacity: 0.84,
  });

  const bark = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 0.92,
    metalness: 0.02,
  });

  const palmBark = new THREE.MeshStandardMaterial({
    color: 0x6f5a44,
    roughness: 0.88,
    metalness: 0.02,
  });

  const foliageDark = new THREE.MeshStandardMaterial({
    color: 0x244c29,
    roughness: 0.68,
    metalness: 0.02,
  });

  const foliageLush = new THREE.MeshStandardMaterial({
    color: 0x3b7134,
    roughness: 0.62,
    metalness: 0.02,
  });

  const palmFrond = new THREE.MeshStandardMaterial({
    color: 0x488035,
    roughness: 0.45,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const bananaLeaf = new THREE.MeshStandardMaterial({
    color: 0x589135,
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
    color: 0x6d726c,
    roughness: 0.88,
    metalness: 0.06,
    flatShading: true,
  });

  const flint = new THREE.MeshStandardMaterial({
    color: 0x494d4f,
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
    dispose: () => {
      textures.forEach((t) => t.dispose());
      allMaterials.forEach((m) => m.dispose());
    },
  };
}

export interface SharedGeometries {
  trunk: THREE.CylinderGeometry;
  root: THREE.CylinderGeometry;
  limb: THREE.CylinderGeometry;
  canopyTop: THREE.DodecahedronGeometry;
  palmSeg: THREE.CylinderGeometry;
  palmFrond: THREE.PlaneGeometry;
  coconut: THREE.SphereGeometry;
  bananaStem: THREE.CylinderGeometry;
  bananaLeaf: THREE.BoxGeometry;
  bananaBunch: THREE.CylinderGeometry;
  rockMain: THREE.DodecahedronGeometry;
  rockChip: THREE.DodecahedronGeometry;
  bushLeaf: THREE.BoxGeometry;
  flowerBud: THREE.SphereGeometry;
  stick: THREE.CylinderGeometry;
  bambooSeg: THREE.CylinderGeometry;
  fernBlade: THREE.PlaneGeometry;
  crateBox: THREE.BoxGeometry;
  crateStrap: THREE.BoxGeometry;
  ruinPillar: THREE.BoxGeometry;
  dispose: () => void;
}

export function createSharedGeometries(): SharedGeometries {
  const trunk = new THREE.CylinderGeometry(0.28, 0.52, 5.6, 8);
  trunk.translate(0, 2.8, 0);

  const root = new THREE.CylinderGeometry(0.12, 0.25, 1.45, 6);
  root.translate(0, 0.55, 0);

  const limb = new THREE.CylinderGeometry(0.11, 0.2, 2.4, 6);
  limb.translate(0, 1.2, 0);

  const canopyTop = new THREE.DodecahedronGeometry(2.2, 1);

  const palmSeg = new THREE.CylinderGeometry(0.16, 0.22, 1.75, 7);
  palmSeg.translate(0, 0.87, 0);

  const palmFrond = new THREE.PlaneGeometry(0.64, 2.7, 2, 4);
  palmFrond.translate(0, 1.35, 0);
  const pos = palmFrond.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setZ(i, -(y * y) * 0.16);
  }
  palmFrond.computeVertexNormals();

  const coconut = new THREE.SphereGeometry(0.2, 8, 8);
  const bananaStem = new THREE.CylinderGeometry(0.14, 0.2, 2.15, 7);
  bananaStem.translate(0, 1.07, 0);
  const bananaLeaf = new THREE.BoxGeometry(0.55, 0.04, 1.9);
  const bananaBunch = new THREE.CylinderGeometry(0.18, 0.12, 0.55, 6);

  const rockMain = new THREE.DodecahedronGeometry(0.78, 0);
  const rockChip = new THREE.DodecahedronGeometry(0.46, 0);

  const bushLeaf = new THREE.BoxGeometry(0.28, 0.03, 0.95);
  const flowerBud = new THREE.SphereGeometry(0.12, 6, 6);

  const stick = new THREE.CylinderGeometry(0.05, 0.07, 1.35, 5);
  const bambooSeg = new THREE.CylinderGeometry(0.09, 0.1, 4.6, 6);
  bambooSeg.translate(0, 2.3, 0);

  const fernBlade = new THREE.PlaneGeometry(0.58, 0.76);
  fernBlade.translate(0, 0.38, 0);

  const crateBox = new THREE.BoxGeometry(0.88, 0.68, 0.88);
  const crateStrap = new THREE.BoxGeometry(0.92, 0.1, 0.92);
  const ruinPillar = new THREE.BoxGeometry(0.75, 2.4, 0.75);
  ruinPillar.translate(0, 1.2, 0);

  const all = [
    trunk,
    root,
    limb,
    canopyTop,
    palmSeg,
    palmFrond,
    coconut,
    bananaStem,
    bananaLeaf,
    bananaBunch,
    rockMain,
    rockChip,
    bushLeaf,
    flowerBud,
    stick,
    bambooSeg,
    fernBlade,
    crateBox,
    crateStrap,
    ruinPillar,
  ];

  return {
    trunk,
    root,
    limb,
    canopyTop,
    palmSeg,
    palmFrond,
    coconut,
    bananaStem,
    bananaLeaf,
    bananaBunch,
    rockMain,
    rockChip,
    bushLeaf,
    flowerBud,
    stick,
    bambooSeg,
    fernBlade,
    crateBox,
    crateStrap,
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
    const trunk = new THREE.Mesh(geos.trunk, mats.bark);
    trunk.castShadow = enableShadow;
    trunk.receiveShadow = true;
    group.add(trunk);

    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3 + 0.4;
      const root = new THREE.Mesh(geos.root, mats.bark);
      root.position.set(Math.cos(angle) * 0.25, 0, Math.sin(angle) * 0.25);
      root.rotation.z = Math.cos(angle) * 0.55;
      root.rotation.x = -Math.sin(angle) * 0.55;
      group.add(root);
    }

    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const limb = new THREE.Mesh(geos.limb, mats.bark);
      limb.position.set(0, 4.4, 0);
      limb.rotation.z = Math.cos(a) * 0.65;
      limb.rotation.x = Math.sin(a) * 0.65;
      group.add(limb);

      const crown = new THREE.Mesh(geos.canopyTop, i % 2 === 0 ? mats.foliageDark : mats.foliageLush);
      crown.position.set(Math.cos(a) * 1.45, 5.8 + (i % 2) * 0.6, Math.sin(a) * 1.45);
      crown.scale.set(1.08, 0.72, 1.08);
      crown.castShadow = enableShadow;
      group.add(crown);
    }

    const topCrown = new THREE.Mesh(geos.canopyTop, mats.foliageLush);
    topCrown.position.set(0, 6.8, 0);
    topCrown.scale.set(1.3, 0.8, 1.3);
    topCrown.castShadow = enableShadow;
    group.add(topCrown);
  } else if (node.kind === 'palm') {
    let curY = 0;
    let curX = 0;
    for (let s = 0; s < 4; s++) {
      const seg = new THREE.Mesh(geos.palmSeg, mats.palmBark);
      seg.position.set(curX, curY, 0);
      seg.rotation.z = -0.07 * (s + 1);
      seg.castShadow = enableShadow;
      group.add(seg);
      curY += 1.6;
      curX += 0.12 * (s + 1);
    }

    for (let c = 0; c < 3; c++) {
      const a = (c * Math.PI * 2) / 3;
      const nut = new THREE.Mesh(geos.coconut, mats.coconut);
      nut.position.set(curX + Math.cos(a) * 0.25, curY - 0.15, Math.sin(a) * 0.25);
      group.add(nut);
    }

    for (let f = 0; f < 6; f++) {
      const a = (f * Math.PI * 2) / 6;
      const frond = new THREE.Mesh(geos.palmFrond, mats.palmFrond);
      frond.position.set(curX, curY + 0.1, 0);
      frond.rotation.y = a;
      frond.rotation.x = Math.PI * 0.36;
      frond.castShadow = enableShadow;
      group.add(frond);
    }
  } else if (node.kind === 'banana') {
    const stem = new THREE.Mesh(geos.bananaStem, mats.bamboo);
    stem.castShadow = enableShadow;
    group.add(stem);

    for (let l = 0; l < 5; l++) {
      const a = (l * Math.PI * 2) / 5;
      const leaf = new THREE.Mesh(geos.bananaLeaf, mats.bananaLeaf);
      leaf.position.set(Math.cos(a) * 0.75, 2.0, Math.sin(a) * 0.75);
      leaf.rotation.y = -a + Math.PI / 2;
      leaf.rotation.x = 0.42;
      leaf.castShadow = enableShadow;
      group.add(leaf);
    }

    const bunch = new THREE.Mesh(geos.bananaBunch, mats.bananaFruit);
    bunch.position.set(0.32, 1.55, 0);
    bunch.rotation.z = -0.25;
    group.add(bunch);
  } else if (node.kind === 'rock') {
    const main = new THREE.Mesh(geos.rockMain, mats.rock);
    main.position.set(0, 0.42, 0);
    main.scale.set(1.2, 0.85, 1.0);
    main.castShadow = enableShadow;
    main.receiveShadow = true;
    group.add(main);

    const chip1 = new THREE.Mesh(geos.rockChip, mats.flint);
    chip1.position.set(0.58, 0.25, 0.32);
    chip1.rotation.set(0.4, 0.8, 0.2);
    group.add(chip1);

    const chip2 = new THREE.Mesh(geos.rockChip, mats.rock);
    chip2.position.set(-0.5, 0.22, -0.35);
    chip2.rotation.set(0.2, 1.5, 0.4);
    group.add(chip2);
  } else if (node.kind === 'bush') {
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const leaf = new THREE.Mesh(geos.bushLeaf, mats.foliageLush);
      leaf.position.set(Math.cos(a) * 0.32, 0.35, Math.sin(a) * 0.32);
      leaf.rotation.y = -a + Math.PI / 2;
      leaf.rotation.x = 0.55;
      group.add(leaf);
    }
    const bud1 = new THREE.Mesh(geos.flowerBud, mats.herbFlower);
    bud1.position.set(0.08, 0.58, 0.06);
    const bud2 = new THREE.Mesh(geos.flowerBud, mats.herbFlower);
    bud2.position.set(-0.1, 0.52, -0.05);
    group.add(bud1, bud2);
  } else if (node.kind === 'stick_pile') {
    for (let i = 0; i < 4; i++) {
      const st = new THREE.Mesh(geos.stick, mats.bark);
      st.position.set((i - 1.5) * 0.14, 0.08 + (i % 2) * 0.06, (i % 2) * 0.1);
      st.rotation.z = Math.PI / 2 + (i - 1.5) * 0.12;
      st.rotation.y = i * 0.55;
      group.add(st);
    }
  } else if (node.kind === 'bamboo') {
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const culm = new THREE.Mesh(geos.bambooSeg, mats.bamboo);
      culm.position.set(Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28);
      culm.rotation.z = ((i % 2) - 0.5) * 0.12;
      culm.scale.y = 0.82 + (i % 3) * 0.18;
      culm.castShadow = enableShadow;
      group.add(culm);

      const tuft = new THREE.Mesh(geos.bushLeaf, mats.foliageLush);
      tuft.position.set(Math.cos(a) * 0.35, 3.9 * culm.scale.y, Math.sin(a) * 0.35);
      tuft.rotation.y = a;
      tuft.rotation.x = 0.4;
      group.add(tuft);
    }
  } else if (node.kind === 'ruin_crate') {
    // Mossy ancient temple stone pillar + weathered expedition supply crate
    const pillar = new THREE.Mesh(geos.ruinPillar, mats.rock);
    pillar.position.set(-1.1, 0, -0.6);
    pillar.rotation.z = 0.14;
    pillar.castShadow = enableShadow;
    group.add(pillar);

    const crate = new THREE.Mesh(geos.crateBox, mats.crateWood);
    crate.position.set(0, 0.34, 0);
    crate.castShadow = enableShadow;
    group.add(crate);

    const strapTop = new THREE.Mesh(geos.crateStrap, mats.crateIron);
    strapTop.position.set(0, 0.56, 0);
    const strapBot = new THREE.Mesh(geos.crateStrap, mats.crateIron);
    strapBot.position.set(0, 0.12, 0);
    group.add(strapTop, strapBot);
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

  return group;
}

export function buildWildlifeGroup(kind: WildlifeKind, mats: ProceduralMaterials): THREE.Group {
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

  return group;
}

function drawPlayerBadge(
  canvas: HTMLCanvasElement,
  name: string,
  colorHex: string,
  isAlly: boolean,
  hp: number,
): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = isAlly ? 'rgba(13, 46, 28, 0.88)' : 'rgba(14, 18, 15, 0.82)';
  ctx.beginPath();
  ctx.roundRect(10, 6, 236, 50, 10);
  ctx.fill();

  ctx.strokeStyle = isAlly ? '#51cf66' : colorHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = isAlly ? '#b2f2bb' : '#f1efe7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = isAlly ? `ALLY · ${name.slice(0, 12)}` : name.slice(0, 16);
  ctx.fillText(label, 128, 25);

  // Mini HP bar inside floating badge
  const pct = Math.max(0, Math.min(1, hp / 100));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(28, 43, 200, 6);
  ctx.fillStyle = isAlly ? '#51cf66' : '#e07a5f';
  ctx.fillRect(28, 43, 200 * pct, 6);
}

export function buildRemotePlayerGroup(
  name: string,
  colorHex: string,
  isAlly: boolean,
  hp: number,
): THREE.Group {
  const group = new THREE.Group();
  const shirtMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x3a4035, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a77e, roughness: 0.68 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x6b5c43, roughness: 0.8 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.32), shirtMat);
  torso.position.y = 1.05;
  group.add(torso);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.22), hatMat);
  pack.position.set(0, 1.08, -0.24);
  group.add(pack);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), skinMat);
  head.position.y = 1.62;
  group.add(head);

  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.04, 10), hatMat);
  hatBrim.position.y = 1.79;
  const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.16, 8), hatMat);
  hatCrown.position.y = 1.88;
  group.add(hatBrim, hatCrown);

  const legGeo = new THREE.BoxGeometry(0.2, 0.68, 0.22);
  const legL = new THREE.Mesh(legGeo, pantsMat);
  legL.position.set(-0.14, 0.34, 0);
  legL.name = 'legL';
  const legR = new THREE.Mesh(legGeo, pantsMat);
  legR.position.set(0.14, 0.34, 0);
  legR.name = 'legR';
  group.add(legL, legR);

  const armGeo = new THREE.BoxGeometry(0.16, 0.62, 0.18);
  const armL = new THREE.Mesh(armGeo, shirtMat);
  armL.position.set(-0.38, 1.05, 0);
  armL.name = 'armL';
  const armR = new THREE.Mesh(armGeo, shirtMat);
  armR.position.set(0.38, 1.05, 0);
  armR.name = 'armR';
  group.add(armL, armR);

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

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  drawPlayerBadge(canvas, name, colorHex, isAlly, hp);

  const labelTex = new THREE.CanvasTexture(canvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: true }),
  );
  sprite.position.set(0, 2.34, 0);
  sprite.scale.set(1.75, 0.44, 1);
  sprite.name = 'badgeSprite';
  sprite.userData = { canvas, tex: labelTex, lastAlly: isAlly, lastHp: hp };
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
): void {
  const sprite = group.getObjectByName('badgeSprite') as THREE.Sprite | undefined;
  if (sprite) {
    const ud = sprite.userData as {
      canvas: HTMLCanvasElement;
      tex: THREE.CanvasTexture;
      lastAlly: boolean;
      lastHp: number;
    };
    if (ud.lastAlly !== isAlly || Math.abs(ud.lastHp - hp) >= 4) {
      ud.lastAlly = isAlly;
      ud.lastHp = hp;
      drawPlayerBadge(ud.canvas, name, colorHex, isAlly, hp);
      ud.tex.needsUpdate = true;
    }
  }
  const tool = group.getObjectByName('heldTool');
  if (tool) {
    tool.visible = Boolean(heldItem);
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
): TerrainChunk {
  const group = new THREE.Group();
  const segs = 20;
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
    if (h < WATER_LEVEL + 0.04) {
      hasWater = true;
      c.setHex(0x4a412d);
    } else if (h < WATER_LEVEL + 0.42) {
      c.setHex(0x9a8b63); // Warm sandy river shoreline
    } else if (h < WATER_LEVEL + 0.9) {
      c.setHex(0x525c36); // Lush riverbank grass
    } else if (biome === 'highland' || h > 8.5) {
      c.setHex(0x505e47); // Highland mossy ridge
    } else if (biome === 'bamboo_basin') {
      c.setHex(0x3c692d);
    } else {
      c.setHex(0x2f5427);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(geo, mats.terrain);
  terrainMesh.position.set(centerX, 0, centerZ);
  terrainMesh.receiveShadow = !isSoftwareGl;
  group.add(terrainMesh);

  let waterMesh: THREE.Mesh | null = null;
  if (hasWater) {
    const waterGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    waterMesh = new THREE.Mesh(waterGeo, mats.water);
    waterMesh.position.set(centerX, WATER_LEVEL, centerZ);
    group.add(waterMesh);
  }

  const rng = createSeededRng((cx * 9187) ^ (cz * 4999) ^ seed);
  const fernMax = 34;
  const fernInstanced = new THREE.InstancedMesh(geos.fernBlade, mats.fern, fernMax);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let fernCount = 0;

  for (let i = 0; i < fernMax; i++) {
    const fx = minX + rng() * CHUNK_SIZE;
    const fz = minZ + rng() * CHUNK_SIZE;
    const fy = getTerrainHeight(fx, fz, seed);
    if (fy < WATER_LEVEL + 0.28) continue;

    dummy.position.set(fx, fy - 0.03, fz);
    dummy.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
    const sc = 0.85 + rng() * 0.35;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();

    fernInstanced.setMatrixAt(fernCount, dummy.matrix);
    tint.setHSL(0.28 + (rng() - 0.5) * 0.05, 0.44, 0.34 + rng() * 0.14);
    fernInstanced.setColorAt(fernCount, tint);
    fernCount++;
  }
  fernInstanced.count = fernCount;
  fernInstanced.instanceMatrix.needsUpdate = true;
  if (fernInstanced.instanceColor) fernInstanced.instanceColor.needsUpdate = true;
  fernInstanced.computeBoundingSphere();
  if (fernCount > 0) {
    group.add(fernInstanced);
  }

  const nodeMeshes = new Map<string, THREE.Group>();
  for (const node of nodes) {
    if (depletedSet.has(node.id)) continue;
    const mesh = buildNodeGroup(node, geos, mats, isSoftwareGl);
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
    fernInstanced: fernCount > 0 ? fernInstanced : null,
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
        { itemId: 'stone_blade', count: 1 },
      ];
  }
}
