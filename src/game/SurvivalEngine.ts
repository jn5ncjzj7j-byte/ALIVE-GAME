import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CHUNK_SIZE,
  DroppedItem,
  ItemId,
  ITEMS,
  RemotePlayerState,
  StructureKind,
  WATER_LEVEL,
  WeatherType,
  WildlifeEntity,
  WorldNode,
  WorldStructure,
  generateChunkNodes,
  getTerrainHeight,
} from '../shared/survivalTypes';
import { SurvivalSoundEngine } from './soundEngine';
import {
  ProceduralMaterials,
  SharedGeometries,
  TerrainChunk,
  buildNodeGroup,
  buildRemotePlayerGroup,
  buildStructureGroup,
  buildTerrainChunk,
  buildWildlifeGroup,
  createProceduralMaterials,
  createSharedGeometries,
  disposeTerrainChunk,
  getNodeYield,
  updateRemotePlayerVisuals,
} from './worldGen';

export interface TargetPrompt {
  type: 'node' | 'structure' | 'drop' | 'wildlife' | 'player' | 'water' | 'build';
  id?: string;
  title: string;
  subtitle: string;
  canInteract: boolean;
  canHit: boolean;
  isAlly?: boolean;
}

export interface EngineCallbacks {
  onTargetChange: (target: TargetPrompt | null) => void;
  onGainItem: (itemId: ItemId, count: number) => void;
  onConsumeItem: (itemId: ItemId, count: number) => boolean;
  onHasItem: (itemId: ItemId, count: number) => boolean;
  onDrinkRiver: () => void;
  onWashMud: () => void;
  onRestAtShelter: () => void;
  onStaminaUse: (amount: number) => boolean;
  onFallDamage: (damage: number) => void;
  onPointerLockChange: (locked: boolean) => void;
  onPositionUpdate: (x: number, y: number, z: number, yaw: number, inWater: boolean) => void;
  onEmitMove: (payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    heldItem: ItemId | null;
    actionState: 'idle' | 'walk' | 'sprint' | 'swing';
  }) => void;
  onEmitNodeHit: (nodeId: string, damage: number) => void;
  onEmitPlaceStructure: (kind: StructureKind, x: number, y: number, z: number, rotY: number) => void;
  onEmitStructureInteract: (
    structureId: string,
    action: 'add_fuel' | 'place_meat' | 'take_meat' | 'take_charcoal' | 'take_water',
  ) => void;
  onEmitPickupDrop: (dropId: string) => void;
  onEmitWildlifeHit: (entityId: string, damage: number) => void;
  onEmitPlayerHit: (targetPlayerId: string, damage: number) => void;
  onEmitAllyInvite: (targetPlayerId: string) => void;
  onStatusToast: (msg: string) => void;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

// Pre-allocated math helpers outside render loop (Zero GC)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _skyDay = new THREE.Color(0x8bc0b8);
const _skySunset = new THREE.Color(0xd98a5b);
const _skyNight = new THREE.Color(0x091216);
const _skyRain = new THREE.Color(0x465b57);
const _tmpColor = new THREE.Color();

export class SurvivalEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public sound: SurvivalSoundEngine;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private mats: ProceduralMaterials;
  private geos: SharedGeometries;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private sunOrb: THREE.Mesh;
  private starPoints: THREE.Points;
  private starGeo: THREE.BufferGeometry;

  private chunks = new Map<string, TerrainChunk>();
  private depletedNodes = new Set<string>();
  private localNodeHp = new Map<string, number>();

  private structureMeshes = new Map<string, { data: WorldStructure; group: THREE.Group }>();
  private dropMeshes = new Map<string, { data: DroppedItem; group: THREE.Group }>();
  private remotePlayers = new Map<
    string,
    { data: RemotePlayerState; group: THREE.Group; tx: number; ty: number; tz: number; tyaw: number }
  >();
  private wildlifeMeshes = new Map<
    string,
    { data: WildlifeEntity; group: THREE.Group; tx: number; ty: number; tz: number; tyaw: number }
  >();

  private burstParticles: BurstParticle[] = [];
  private burstGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);

  private rainPoints: THREE.Points;
  private rainGeo: THREE.BufferGeometry;

  private viewModelGroup: THREE.Group;
  private torchLight: THREE.PointLight;
  private heldItem: ItemId | null = null;
  private swingTimer = 0;
  private bobPhase = 0;

  private buildPreviewKind: StructureKind | null = null;
  private buildGhostGroup: THREE.Group | null = null;
  private buildGhostValid = false;

  private seed = 482719;
  private worldTime = 9.0;
  private weather: WeatherType = 'clear';
  private localPlayerId = '';
  private localAllyIds = new Set<string>();
  private isPlaying = false;
  private isDead = false;
  private uiBlocked = false;

  private pos = new THREE.Vector3(0, 2.5, 0);
  private velY = 0;
  private onGround = true;
  private maxFallY = 2.5;
  private yaw = 0;
  private pitch = -0.08;

  private keys: Record<string, boolean> = {};
  private touchMove = { x: 0, y: 0 };
  private touchSprint = false;
  private isSprinting = false;

  private frameId = 0;
  private clock = new THREE.Clock();
  private lastChunkKey = '';
  private lastEmitTime = 0;
  private lastTargetCheck = 0;
  private currentTarget: TargetPrompt | null = null;
  private lastTargetKey = '';
  private disposed = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.sound = new SurvivalSoundEngine();

    this.isSoftwareGl = (() => {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8bc0b8);
    this.fog = new THREE.FogExp2(0x8bc0b8, 0.0095);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      72,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.12,
      260,
    );
    this.scene.add(this.camera);

    this.hemiLight = new THREE.HemisphereLight(0xa5d8ff, 0x3b4d2b, 0.74);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d0, 1.6);
    this.sunLight.position.set(24, 38, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 100;
    const d = 32;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Sun orb + night starfield dome
    this.sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff3bf, fog: false }),
    );
    this.scene.add(this.sunOrb);

    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 175;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      starPos[i * 3 + 1] = Math.sin(phi) * r + 15;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    this.starGeo = new THREE.BufferGeometry();
    this.starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starPoints = new THREE.Points(
      this.starGeo,
      new THREE.PointsMaterial({ color: 0xf1f3f5, size: 1.1, fog: false, transparent: true, opacity: 0 }),
    );
    this.scene.add(this.starPoints);

    this.mats = createProceduralMaterials(this.renderer);
    this.geos = createSharedGeometries();

    this.viewModelGroup = new THREE.Group();
    this.viewModelGroup.position.set(0.32, -0.28, -0.45);
    this.camera.add(this.viewModelGroup);

    this.torchLight = new THREE.PointLight(0xff922b, 0, 16, 1.65);
    this.torchLight.position.set(0.25, 0.1, -0.45);
    this.camera.add(this.torchLight);
    this.rebuildViewModel();

    const rainCount = 480;
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPositions[i * 3] = (Math.random() - 0.5) * 28;
      rainPositions[i * 3 + 1] = Math.random() * 14;
      rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbe4e6,
      size: 0.09,
      transparent: true,
      opacity: 0.55,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);

    this.pos.y = getTerrainHeight(0, 0, this.seed);
    this.maxFallY = this.pos.y;
    this.updateChunks(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('pointerlockchange', this.onPointerLock);
    document.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onCanvasMouseDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys[e.code] = true;
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;

    if (e.code === 'Space') {
      this.triggerJump();
    } else if (e.code === 'KeyE') {
      this.triggerInteract();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private onPointerLock = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.callbacks.onPointerLockChange(locked);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;
    if (document.pointerLockElement !== this.renderer.domElement) return;
    const sens = 0.0022;
    this.yaw -= e.movementX * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.42, 1.42);
  };

  private onCanvasMouseDown = (e: MouseEvent): void => {
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;
    this.sound.init();
    if (e.button === 0) {
      if (document.pointerLockElement !== this.renderer.domElement) {
        this.requestPointerLock();
      } else {
        this.triggerPrimaryAction();
      }
    } else if (e.button === 2 && this.buildPreviewKind) {
      this.setBuildPreview(null);
    }
  };

  public requestPointerLock(): void {
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Mobile browsers don't support pointer lock
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  public setUiBlocked(blocked: boolean): void {
    this.uiBlocked = blocked;
    if (blocked) {
      this.keys = {};
      this.exitPointerLock();
    }
  }

  public setDead(dead: boolean): void {
    this.isDead = dead;
    if (dead) {
      this.exitPointerLock();
    }
  }

  public respawnAtCamp(): void {
    this.isDead = false;
    const y = getTerrainHeight(0, 0, this.seed);
    this.pos.set(0, y, 0);
    this.velY = 0;
    this.onGround = true;
    this.maxFallY = y;
    this.updateChunks(true);
  }

  public setTouchMove(x: number, y: number, sprint: boolean): void {
    this.touchMove.x = x;
    this.touchMove.y = y;
    this.touchSprint = sprint;
  }

  public addLookDelta(dx: number, dy: number): void {
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;
    const sens = 0.0045;
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.42, 1.42);
  }

  public setSprinting(sprint: boolean): void {
    this.isSprinting = sprint;
  }

  public triggerJump(): void {
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;
    if (this.onGround) {
      if (this.callbacks.onStaminaUse(8)) {
        this.velY = 6.2;
        this.onGround = false;
      }
    }
  }

  public setHeldItem(itemId: ItemId | null): void {
    if (this.heldItem === itemId) return;
    this.heldItem = itemId;
    this.rebuildViewModel();
  }

  public setBuildPreview(kind: StructureKind | null): void {
    this.buildPreviewKind = kind;
    if (this.buildGhostGroup) {
      this.scene.remove(this.buildGhostGroup);
      this.buildGhostGroup = null;
    }
    if (!kind) return;

    const previewMat = new THREE.MeshBasicMaterial({
      color: 0x40c057,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
    });
    const ghost = new THREE.Group();
    if (kind === 'campfire') {
      ghost.add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.25, 8), previewMat));
    } else if (kind === 'shelter') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.4), previewMat);
      box.position.y = 1.1;
      ghost.add(box);
    } else {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.45, 1.5, 8), previewMat);
      cyl.position.y = 0.75;
      ghost.add(cyl);
    }
    this.buildGhostGroup = ghost;
    this.scene.add(ghost);
  }

  private spawnHitBurst(x: number, y: number, z: number, colorHex: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(this.burstGeo, mat);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.burstParticles.push({
        mesh,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 1.5 + Math.random() * 3.0,
        vz: (Math.random() - 0.5) * 4.5,
        life: 0.45,
      });
    }
  }

  private rebuildViewModel(): void {
    while (this.viewModelGroup.children.length > 0) {
      this.viewModelGroup.remove(this.viewModelGroup.children[0]);
    }
    this.torchLight.intensity = 0;

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a77e, roughness: 0.7 });
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.26), skinMat);
    hand.position.set(0, -0.02, 0.06);
    this.viewModelGroup.add(hand);

    if (this.heldItem === 'stone_axe') {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.56, 6), this.mats.bark);
      handle.position.set(0, 0.16, -0.08);
      handle.rotation.x = -0.22;
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.09, 0), this.mats.flint);
      head.scale.set(0.55, 0.85, 1.5);
      head.position.set(0, 0.36, -0.16);
      const lash = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.014, 5, 8), this.mats.thatch);
      lash.position.set(0, 0.33, -0.12);
      this.viewModelGroup.add(handle, head, lash);
    } else if (this.heldItem === 'wooden_spear') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 1.25, 6), this.mats.bamboo);
      shaft.rotation.x = -Math.PI / 2 + 0.18;
      shaft.position.set(0, 0.06, -0.35);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 5), this.mats.flint);
      tip.rotation.x = -Math.PI / 2 + 0.18;
      tip.position.set(0, 0.18, -0.98);
      this.viewModelGroup.add(shaft, tip);
    } else if (this.heldItem === 'stone_blade') {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 4), this.mats.flint);
      blade.rotation.x = -0.35;
      blade.position.set(0, 0.12, -0.12);
      this.viewModelGroup.add(blade);
    } else if (this.heldItem === 'torch') {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.52, 6), this.mats.bark);
      stick.position.set(0, 0.16, -0.08);
      stick.rotation.x = -0.2;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), this.mats.ember);
      tip.position.set(0, 0.4, -0.13);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.18, 6), this.mats.flame);
      flame.position.set(0, 0.5, -0.15);
      this.viewModelGroup.add(stick, tip, flame);
      this.torchLight.intensity = 3.8;
    } else if (this.heldItem === 'leaf_bandage') {
      const wrap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.14, 8),
        this.mats.foliageLush,
      );
      wrap.position.set(0, 0.06, -0.1);
      this.viewModelGroup.add(wrap);
    } else if (this.heldItem === 'coconut_bidon') {
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), this.mats.coconut);
      nut.position.set(0, 0.06, -0.1);
      this.viewModelGroup.add(nut);
    }
  }

  public initWorld(payload: {
    playerId: string;
    seed: number;
    worldTime: number;
    weather: WeatherType;
    depletedNodes: string[];
    structures: WorldStructure[];
    droppedItems: DroppedItem[];
    wildlife: WildlifeEntity[];
    players: RemotePlayerState[];
  }): void {
    this.sound.init();
    this.localPlayerId = payload.playerId;
    this.seed = payload.seed;
    this.worldTime = payload.worldTime;
    this.weather = payload.weather;
    this.isPlaying = true;
    this.isDead = false;

    this.depletedNodes = new Set(payload.depletedNodes);

    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
      disposeTerrainChunk(chunk);
    }
    this.chunks.clear();
    this.lastChunkKey = '';

    this.pos.set(0, getTerrainHeight(0, 0, this.seed), 0);
    this.maxFallY = this.pos.y;
    this.updateChunks(true);

    for (const entry of this.structureMeshes.values()) this.scene.remove(entry.group);
    this.structureMeshes.clear();
    payload.structures.forEach((s) => this.addOrUpdateStructure(s));

    for (const entry of this.dropMeshes.values()) this.scene.remove(entry.group);
    this.dropMeshes.clear();
    payload.droppedItems.forEach((d) => this.addDrop(d));

    for (const entry of this.remotePlayers.values()) this.scene.remove(entry.group);
    this.remotePlayers.clear();
    this.syncTick({
      worldTime: payload.worldTime,
      weather: payload.weather,
      players: payload.players,
      wildlife: payload.wildlife,
    });
  }

  public syncTick(payload: {
    worldTime: number;
    weather: WeatherType;
    players: RemotePlayerState[];
    wildlife: WildlifeEntity[];
  }): void {
    this.worldTime = payload.worldTime;
    this.weather = payload.weather;

    const isNight = this.worldTime < 6.0 || this.worldTime > 19.0;
    this.sound.updateAtmosphere(this.weather, isNight);

    const me = payload.players.find((p) => p.id === this.localPlayerId);
    this.localAllyIds = new Set(me?.allyIds ?? []);

    const seenPlayers = new Set<string>();
    for (const p of payload.players) {
      if (p.id === this.localPlayerId) continue;
      seenPlayers.add(p.id);
      const isAlly = this.localAllyIds.has(p.id);
      const existing = this.remotePlayers.get(p.id);
      if (!existing) {
        const group = buildRemotePlayerGroup(p.name, p.color, isAlly, p.hp);
        group.position.set(p.x, p.y, p.z);
        this.scene.add(group);
        this.remotePlayers.set(p.id, {
          data: p,
          group,
          tx: p.x,
          ty: p.y,
          tz: p.z,
          tyaw: p.yaw,
        });
      } else {
        existing.data = p;
        existing.tx = p.x;
        existing.ty = p.y;
        existing.tz = p.z;
        existing.tyaw = p.yaw;
        existing.group.visible = !p.isDead;
        updateRemotePlayerVisuals(existing.group, p.name, p.color, isAlly, p.hp, p.heldItem);
      }
    }
    for (const [id, entry] of this.remotePlayers) {
      if (!seenPlayers.has(id)) {
        this.scene.remove(entry.group);
        this.remotePlayers.delete(id);
      }
    }

    const seenWildlife = new Set<string>();
    for (const w of payload.wildlife) {
      seenWildlife.add(w.id);
      const existing = this.wildlifeMeshes.get(w.id);
      if (!existing) {
        const group = buildWildlifeGroup(w.kind, this.mats);
        group.position.set(w.x, w.y, w.z);
        group.rotation.y = w.yaw;
        this.scene.add(group);
        this.wildlifeMeshes.set(w.id, {
          data: w,
          group,
          tx: w.x,
          ty: w.y,
          tz: w.z,
          tyaw: w.yaw,
        });
      } else {
        existing.data = w;
        existing.tx = w.x;
        existing.ty = w.y;
        existing.tz = w.z;
        existing.tyaw = w.yaw;
      }
    }
    for (const [id, entry] of this.wildlifeMeshes) {
      if (!seenWildlife.has(id)) {
        this.scene.remove(entry.group);
        this.wildlifeMeshes.delete(id);
      }
    }
  }

  public removeRemotePlayer(playerId: string): void {
    const entry = this.remotePlayers.get(playerId);
    if (entry) {
      this.scene.remove(entry.group);
      this.remotePlayers.delete(playerId);
    }
  }

  public markNodeDepleted(nodeId: string): void {
    this.depletedNodes.add(nodeId);
    this.localNodeHp.delete(nodeId);
    for (const chunk of this.chunks.values()) {
      const mesh = chunk.nodeMeshes.get(nodeId);
      if (mesh) {
        chunk.group.remove(mesh);
        chunk.nodeMeshes.delete(nodeId);
        break;
      }
    }
  }

  public markNodeRespawned(nodeId: string): void {
    this.depletedNodes.delete(nodeId);
    this.localNodeHp.delete(nodeId);
    for (const chunk of this.chunks.values()) {
      const node = chunk.nodes.find((n) => n.id === nodeId);
      if (node && !chunk.nodeMeshes.has(nodeId)) {
        const mesh = buildNodeGroup(node, this.geos, this.mats, this.isSoftwareGl);
        chunk.nodeMeshes.set(nodeId, mesh);
        chunk.group.add(mesh);
        break;
      }
    }
  }

  public addOrUpdateStructure(st: WorldStructure): void {
    const existing = this.structureMeshes.get(st.id);
    if (existing) {
      this.scene.remove(existing.group);
    }
    const group = buildStructureGroup(st, this.mats, this.isSoftwareGl);
    this.scene.add(group);
    this.structureMeshes.set(st.id, { data: st, group });
  }

  public addDrop(drop: DroppedItem): void {
    if (this.dropMeshes.has(drop.id)) return;
    const group = new THREE.Group();
    group.position.set(drop.x, drop.y + 0.16, drop.z);
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.18, 0),
      drop.itemId === 'raw_meat'
        ? new THREE.MeshStandardMaterial({ color: 0xb5443a, roughness: 0.65 })
        : this.mats.herbFlower,
    );
    group.add(mesh);
    this.scene.add(group);
    this.dropMeshes.set(drop.id, { data: drop, group });
  }

  public removeDrop(dropId: string): void {
    const entry = this.dropMeshes.get(dropId);
    if (entry) {
      this.scene.remove(entry.group);
      this.dropMeshes.delete(dropId);
    }
  }

  public triggerPrimaryAction(): void {
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;
    this.sound.init();

    if (this.buildPreviewKind && this.buildGhostGroup) {
      if (!this.buildGhostValid) {
        this.callbacks.onStatusToast('Cannot place structure underwater.');
        return;
      }
      const gx = this.buildGhostGroup.position.x;
      const gy = this.buildGhostGroup.position.y;
      const gz = this.buildGhostGroup.position.z;
      this.callbacks.onEmitPlaceStructure(this.buildPreviewKind, gx, gy, gz, this.yaw);
      this.sound.playCraft();
      this.setBuildPreview(null);
      return;
    }

    if (this.swingTimer > 0.05) return;
    this.swingTimer = 0.32;
    this.sound.playSwing();

    const target = this.currentTarget;
    if (!target) return;

    if (target.type === 'player' && target.id) {
      if (target.isAlly) {
        this.callbacks.onStatusToast('Friendly fire blocked: cannot hit an ally.');
        return;
      }
      if (!this.callbacks.onStaminaUse(7)) return;
      const dmg =
        this.heldItem === 'wooden_spear'
          ? 24
          : this.heldItem === 'stone_axe'
            ? 18
            : this.heldItem === 'stone_blade'
              ? 14
              : 8;
      this.sound.playChop();
      const entry = this.remotePlayers.get(target.id);
      if (entry) {
        this.spawnHitBurst(entry.group.position.x, entry.group.position.y + 1.1, entry.group.position.z, 0xe05252);
      }
      this.callbacks.onEmitPlayerHit(target.id, dmg);
      return;
    }

    if (target.type === 'wildlife' && target.id) {
      if (!this.callbacks.onStaminaUse(7)) return;
      const dmg =
        this.heldItem === 'wooden_spear'
          ? 28
          : this.heldItem === 'stone_axe'
            ? 20
            : this.heldItem === 'stone_blade'
              ? 15
              : 8;
      this.sound.playChop();
      const entry = this.wildlifeMeshes.get(target.id);
      if (entry) {
        this.spawnHitBurst(entry.group.position.x, entry.group.position.y + 0.5, entry.group.position.z, 0xe05252);
      }
      this.callbacks.onEmitWildlifeHit(target.id, dmg);
      return;
    }

    if (target.type === 'node' && target.id) {
      if (!this.callbacks.onStaminaUse(4)) return;
      const found = this.findNodeById(target.id);
      if (!found) return;
      const { node, mesh } = found;

      if (node.kind === 'rock') {
        this.sound.playRockHit();
        this.spawnHitBurst(node.x, node.y + 0.6, node.z, 0xadb5bd);
      } else if (node.kind === 'bush' || node.kind === 'stick_pile') {
        this.sound.playRustle();
        this.spawnHitBurst(node.x, node.y + 0.4, node.z, 0x69db7c);
      } else {
        this.sound.playChop();
        this.spawnHitBurst(node.x, node.y + 1.1, node.z, 0xc9965b);
      }

      mesh.rotation.z = 0.06;
      window.setTimeout(() => {
        mesh.rotation.z = 0;
      }, 90);

      const dmg =
        this.heldItem === 'stone_axe'
          ? 2
          : this.heldItem === 'stone_blade' || this.heldItem === 'wooden_spear'
            ? 1.5
            : 1;
      const curHp = this.localNodeHp.get(node.id) ?? node.maxHp;
      const nextHp = curHp - dmg;
      this.callbacks.onEmitNodeHit(node.id, dmg);

      if (nextHp <= 0) {
        this.markNodeDepleted(node.id);
        const yields = getNodeYield(node.kind, this.heldItem);
        for (const y of yields) {
          this.callbacks.onGainItem(y.itemId, y.count);
        }
      } else {
        this.localNodeHp.set(node.id, nextHp);
      }
    }
  }

  public triggerInteract(): void {
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;
    this.sound.init();

    const target = this.currentTarget;
    if (!target) return;

    if (target.type === 'player' && target.id && !target.isAlly) {
      this.callbacks.onEmitAllyInvite(target.id);
      this.sound.playCraft();
      return;
    }

    if (target.type === 'drop' && target.id) {
      const entry = this.dropMeshes.get(target.id);
      if (entry) {
        this.callbacks.onGainItem(entry.data.itemId, entry.data.count);
        this.callbacks.onEmitPickupDrop(entry.data.id);
        this.sound.playRustle();
      }
      return;
    }

    if (target.type === 'water') {
      this.sound.playSplash();
      this.callbacks.onWashMud();
      this.callbacks.onDrinkRiver();
      return;
    }

    if (target.type === 'node' && target.id) {
      const found = this.findNodeById(target.id);
      if (
        found &&
        (found.node.kind === 'bush' ||
          found.node.kind === 'stick_pile' ||
          found.node.kind === 'banana' ||
          found.node.kind === 'ruin_crate')
      ) {
        this.triggerPrimaryAction();
      }
      return;
    }

    if (target.type === 'structure' && target.id) {
      const entry = this.structureMeshes.get(target.id);
      if (!entry) return;
      const st = entry.data;

      if (st.kind === 'shelter') {
        this.callbacks.onRestAtShelter();
        this.sound.playRustle();
        return;
      }

      if (st.kind === 'water_collector') {
        if (st.waterLevel >= 20) {
          this.callbacks.onEmitStructureInteract(st.id, 'take_water');
          this.callbacks.onGainItem('coconut_bidon', 1);
          this.sound.playSplash();
        } else {
          this.callbacks.onStatusToast('Water collector needs more rain or dew.');
        }
        return;
      }

      if (st.kind === 'campfire') {
        if (st.hasCookedMeat) {
          this.callbacks.onEmitStructureInteract(st.id, 'take_meat');
          this.callbacks.onGainItem('cooked_meat', 1);
          this.sound.playCraft();
        } else if (!st.hasRawMeat && st.fuel > 0 && this.callbacks.onHasItem('raw_meat', 1)) {
          if (this.callbacks.onConsumeItem('raw_meat', 1)) {
            this.callbacks.onEmitStructureInteract(st.id, 'place_meat');
            this.sound.playCraft();
          }
        } else if (st.fuel < 85 && this.callbacks.onHasItem('stick', 1)) {
          if (this.callbacks.onConsumeItem('stick', 1)) {
            this.callbacks.onEmitStructureInteract(st.id, 'add_fuel');
            this.sound.playRustle();
          }
        } else if (st.charcoalCount > 0) {
          this.callbacks.onEmitStructureInteract(st.id, 'take_charcoal');
          this.callbacks.onGainItem('charcoal', 1);
          this.sound.playRustle();
        } else {
          this.callbacks.onStatusToast('Need Raw Meat or Stick fuel for campfire.');
        }
      }
    }
  }

  private findNodeById(nodeId: string): { node: WorldNode; mesh: THREE.Group } | null {
    for (const chunk of this.chunks.values()) {
      const mesh = chunk.nodeMeshes.get(nodeId);
      if (mesh) {
        const node = chunk.nodes.find((n) => n.id === nodeId);
        if (node) return { node, mesh };
      }
    }
    return null;
  }

  private updateChunks(force = false): void {
    const pcx = Math.floor(this.pos.x / CHUNK_SIZE);
    const pcz = Math.floor(this.pos.z / CHUNK_SIZE);
    const key = `${pcx}_${pcz}`;
    if (!force && key === this.lastChunkKey) return;
    this.lastChunkKey = key;

    // 9x9 = 81 chunks (288m x 288m active 3D island horizon)
    const radius = 4;
    const wanted = new Set<string>();

    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const ck = `${cx}_${cz}`;
        wanted.add(ck);
        if (!this.chunks.has(ck)) {
          const nodes = generateChunkNodes(cx, cz, this.seed);
          const chunk = buildTerrainChunk(
            cx,
            cz,
            this.seed,
            nodes,
            this.depletedNodes,
            this.geos,
            this.mats,
            this.isSoftwareGl,
          );
          this.chunks.set(ck, chunk);
          this.scene.add(chunk.group);
        }
      }
    }

    for (const [ck, chunk] of this.chunks) {
      if (!wanted.has(ck)) {
        this.scene.remove(chunk.group);
        disposeTerrainChunk(chunk);
        this.chunks.delete(ck);
      }
    }
  }

  private updateAtmosphere(dt: number, elapsed: number): void {
    const sunAngle = ((this.worldTime - 6) / 12.5) * Math.PI;
    const isDay = this.worldTime >= 5.5 && this.worldTime <= 19.0;
    const daySin = Math.max(0, Math.sin(sunAngle));

    if (this.weather === 'rain') {
      _tmpColor.copy(_skyRain).lerp(_skyNight, isDay ? 0.15 : 0.82);
      this.fog.density = THREE.MathUtils.damp(this.fog.density, 0.02, 1.5, dt);
    } else if (isDay) {
      const duskFactor = Math.max(0, 1 - daySin * 2.1);
      _tmpColor.copy(_skyDay).lerp(_skySunset, duskFactor * 0.7);
      this.fog.density = THREE.MathUtils.damp(this.fog.density, 0.0095, 1.5, dt);
    } else {
      _tmpColor.copy(_skyNight);
      this.fog.density = THREE.MathUtils.damp(this.fog.density, 0.017, 1.5, dt);
    }

    (this.scene.background as THREE.Color).lerp(_tmpColor, 0.05);
    this.fog.color.copy(this.scene.background as THREE.Color);

    const weatherDim = this.weather === 'rain' ? 0.45 : this.weather === 'overcast' ? 0.72 : 1.0;
    this.sunLight.intensity = (0.2 + daySin * 1.65) * weatherDim;
    this.hemiLight.intensity = (0.3 + daySin * 0.55) * weatherDim;

    this.sunLight.position.set(
      this.pos.x + Math.cos(sunAngle) * 38,
      this.pos.y + Math.max(8, Math.sin(sunAngle) * 42),
      this.pos.z + 20,
    );
    this.sunLight.target.position.copy(this.pos);
    this.sunLight.target.updateMatrixWorld();

    // Update sky sun orb & night stars
    this.sunOrb.visible = isDay && this.weather !== 'rain';
    this.sunOrb.position.set(
      this.pos.x + Math.cos(sunAngle) * 150,
      this.pos.y + Math.sin(sunAngle) * 140,
      this.pos.z + 65,
    );
    this.starPoints.position.set(this.pos.x, this.pos.y, this.pos.z);
    (this.starPoints.material as THREE.PointsMaterial).opacity = isDay ? 0 : 0.85;

    // Gentle water shimmer
    this.mats.water.map?.offset.set(elapsed * 0.02, elapsed * 0.014);

    // Rain particles
    this.rainPoints.visible = this.weather === 'rain';
    if (this.rainPoints.visible) {
      this.rainPoints.position.set(this.pos.x, this.pos.y, this.pos.z);
      const arr = this.rainGeo.attributes.position.array as Float32Array;
      for (let i = 1; i < arr.length; i += 3) {
        arr[i] -= dt * 16;
        if (arr[i] < -2) arr[i] = 12;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }

    // Burst particles update
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const p = this.burstParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.burstParticles.splice(i, 1);
      } else {
        p.vy -= 12 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(p.life * 2);
      }
    }

    if (this.heldItem === 'torch') {
      this.torchLight.intensity = 3.5 + Math.sin(elapsed * 18) * 0.45;
    }
    for (const entry of this.structureMeshes.values()) {
      if (entry.data.kind === 'campfire') {
        const light = entry.group.getObjectByName('fireLight') as THREE.PointLight | undefined;
        const flame = entry.group.getObjectByName('flame');
        if (light && entry.data.fuel > 0) {
          light.intensity = 3.8 + Math.sin(elapsed * 15 + entry.data.x) * 0.65;
        }
        if (flame && entry.data.fuel > 0) {
          flame.scale.set(
            1 + Math.sin(elapsed * 14) * 0.12,
            1 + Math.cos(elapsed * 19) * 0.18,
            1 + Math.sin(elapsed * 14) * 0.12,
          );
        }
      }
    }
  }

  private evaluateTarget(): void {
    _vec3A.set(0, 0, -1).applyEuler(this.camera.rotation).normalize();
    const eyeX = this.camera.position.x;
    const eyeY = this.camera.position.y;
    const eyeZ = this.camera.position.z;

    if (this.buildPreviewKind) {
      this.commitTarget({
        type: 'build',
        title: `Place ${this.buildPreviewKind.replace('_', ' ')}`,
        subtitle: 'Click / Tap Action to build · Right-click to cancel',
        canInteract: true,
        canHit: true,
      });
      return;
    }

    let bestScore = Infinity;
    let bestTarget: TargetPrompt | null = null;

    // 1. Check nearby Survivors (Allies vs Non-Allies)
    for (const [id, entry] of this.remotePlayers) {
      if (entry.data.isDead) continue;
      _vec3B.set(
        entry.group.position.x - eyeX,
        entry.group.position.y + 1.15 - eyeY,
        entry.group.position.z - eyeZ,
      );
      const dist = _vec3B.length();
      if (dist > 4.4) continue;
      _vec3B.divideScalar(dist);
      if (_vec3A.dot(_vec3B) > 0.87 && dist < bestScore) {
        bestScore = dist;
        const isAlly = this.localAllyIds.has(id);
        bestTarget = {
          type: 'player',
          id,
          isAlly,
          title: isAlly ? `Ally · ${entry.data.name}` : `Survivor · ${entry.data.name}`,
          subtitle: isAlly
            ? 'Friendly Fire Protected (Cannot Hit)'
            : '[E] Invite to Ally · [Click] Attack',
          canInteract: !isAlly,
          canHit: !isAlly,
        };
      }
    }

    // 2. Check wildlife (4.4m)
    for (const [id, entry] of this.wildlifeMeshes) {
      _vec3B.set(
        entry.group.position.x - eyeX,
        entry.group.position.y + 0.5 - eyeY,
        entry.group.position.z - eyeZ,
      );
      const dist = _vec3B.length();
      if (dist > 4.4) continue;
      _vec3B.divideScalar(dist);
      if (_vec3A.dot(_vec3B) > 0.86 && dist < bestScore) {
        bestScore = dist;
        const name =
          entry.data.kind === 'jaguar'
            ? 'Jungle Jaguar'
            : entry.data.kind === 'caiman'
              ? 'River Caiman'
              : 'Wild Boar';
        bestTarget = {
          type: 'wildlife',
          id,
          title: name,
          subtitle: `HP ${Math.ceil(entry.data.hp)}/${entry.data.maxHp} · Attack to hunt`,
          canInteract: false,
          canHit: true,
        };
      }
    }

    // 3. Dropped items (3.5m)
    for (const [id, entry] of this.dropMeshes) {
      _vec3B.set(entry.group.position.x - eyeX, entry.group.position.y - eyeY, entry.group.position.z - eyeZ);
      const dist = _vec3B.length();
      if (dist > 3.5) continue;
      _vec3B.divideScalar(dist);
      if (_vec3A.dot(_vec3B) > 0.88 && dist < bestScore) {
        bestScore = dist;
        const def = ITEMS[entry.data.itemId];
        bestTarget = {
          type: 'drop',
          id,
          title: `${def.name} ×${entry.data.count}`,
          subtitle: 'Pick up [E]',
          canInteract: true,
          canHit: false,
        };
      }
    }

    // 4. Structures (3.8m)
    for (const [id, entry] of this.structureMeshes) {
      const st = entry.data;
      _vec3B.set(st.x - eyeX, st.y + 0.6 - eyeY, st.z - eyeZ);
      const dist = _vec3B.length();
      if (dist > 3.8) continue;
      _vec3B.divideScalar(dist);
      if (_vec3A.dot(_vec3B) > 0.84 && dist < bestScore) {
        bestScore = dist;
        let title = 'Structure';
        let subtitle = '[E] Interact';
        if (st.kind === 'campfire') {
          title = `Campfire (Fuel ${Math.round(st.fuel)}%)`;
          if (st.hasCookedMeat) subtitle = '[E] Take Cooked Meat';
          else if (st.hasRawMeat) subtitle = `Cooking meat (${Math.round(st.cookingMeat)}%)`;
          else if (st.fuel > 0 && this.callbacks.onHasItem('raw_meat', 1)) subtitle = '[E] Roast Raw Meat';
          else if (this.callbacks.onHasItem('stick', 1)) subtitle = '[E] Add Stick Fuel';
          else if (st.charcoalCount > 0) subtitle = `[E] Collect Charcoal (${st.charcoalCount})`;
          else subtitle = 'Bring Sticks or Raw Meat';
        } else if (st.kind === 'shelter') {
          title = 'Leaf Shelter';
          subtitle = '[E] Rest & Recover Energy';
        } else if (st.kind === 'water_collector') {
          title = `Water Collector (${Math.round(st.waterLevel)}%)`;
          subtitle = st.waterLevel >= 20 ? '[E] Fill Clean Water Bidon' : 'Collecting rain & morning dew';
        }
        bestTarget = { type: 'structure', id, title, subtitle, canInteract: true, canHit: false };
      }
    }

    // 5. Resource nodes
    const pcx = Math.floor(this.pos.x / CHUNK_SIZE);
    const pcz = Math.floor(this.pos.z / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const chunk = this.chunks.get(`${pcx + dx}_${pcz + dz}`);
        if (!chunk) continue;
        for (const node of chunk.nodes) {
          if (this.depletedNodes.has(node.id)) continue;
          _vec3B.set(node.x - eyeX, node.y + 0.9 - eyeY, node.z - eyeZ);
          const dist = _vec3B.length();
          if (dist > 3.8) continue;
          _vec3B.divideScalar(dist);
          if (_vec3A.dot(_vec3B) > 0.88 && dist < bestScore) {
            bestScore = dist;
            const labels: Record<string, string> = {
              tree: 'Canopy Tree',
              palm: 'Coconut Palm',
              banana: 'Wild Banana Tree',
              rock: 'River Flint Outcrop',
              bush: 'Molineria Herb Bush',
              stick_pile: 'Fallen Branches',
              bamboo: 'Bamboo Clump',
              ruin_crate: 'Expedition Supply Crate',
            };
            const quick =
              node.kind === 'bush' ||
              node.kind === 'stick_pile' ||
              node.kind === 'banana' ||
              node.kind === 'ruin_crate';
            bestTarget = {
              type: 'node',
              id: node.id,
              title: labels[node.kind] || 'Resource',
              subtitle: quick ? 'Gather / Open [Click / E]' : 'Chop / Mine [Click]',
              canInteract: quick,
              canHit: true,
            };
          }
        }
      }
    }

    // 6. River water
    if (!bestTarget) {
      const lookX = this.pos.x + _vec3A.x * 2.2;
      const lookZ = this.pos.z + _vec3A.z * 2.2;
      const lookH = getTerrainHeight(lookX, lookZ, this.seed);
      const hereH = getTerrainHeight(this.pos.x, this.pos.z, this.seed);
      if (lookH < WATER_LEVEL + 0.05 || hereH < WATER_LEVEL + 0.05) {
        bestTarget = {
          type: 'water',
          title: 'Amazon River Water',
          subtitle: '[E] Drink (Parasite Risk) & Wash Mud',
          canInteract: true,
          canHit: false,
        };
      }
    }

    this.commitTarget(bestTarget);
  }

  private commitTarget(next: TargetPrompt | null): void {
    const key = next
      ? `${next.type}:${next.id || ''}:${next.title}:${next.subtitle}:${next.isAlly ? 1 : 0}`
      : '';
    if (key !== this.lastTargetKey) {
      this.lastTargetKey = key;
      this.currentTarget = next;
      this.callbacks.onTargetChange(next);
    }
  }

  private updatePlayerPhysics(dt: number): void {
    const forwardInput =
      (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
      (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
      this.touchMove.y;
    const strafeInput =
      (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
      (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) +
      this.touchMove.x;

    const wantsMove = Math.abs(forwardInput) > 0.05 || Math.abs(strafeInput) > 0.05;
    const wantsSprint =
      (Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) ||
        this.touchSprint ||
        this.isSprinting) &&
      wantsMove;
    const sprinting = wantsSprint && this.callbacks.onStaminaUse(dt * 15);

    const groundH = getTerrainHeight(this.pos.x, this.pos.z, this.seed);
    const inWater = groundH < WATER_LEVEL - 0.05;
    const baseSpeed = inWater ? 3.2 : sprinting ? 7.8 : 4.8;

    if (wantsMove) {
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const moveX = -sinY * forwardInput + cosY * strafeInput;
      const moveZ = -cosY * forwardInput - sinY * strafeInput;
      const len = Math.hypot(moveX, moveZ) || 1;
      const nx = this.pos.x + (moveX / len) * baseSpeed * dt;
      const nz = this.pos.z + (moveZ / len) * baseSpeed * dt;

      let blocked = false;
      const pcx = Math.floor(nx / CHUNK_SIZE);
      const pcz = Math.floor(nz / CHUNK_SIZE);
      const chunk = this.chunks.get(`${pcx}_${pcz}`);
      if (chunk) {
        for (const node of chunk.nodes) {
          if (this.depletedNodes.has(node.id)) continue;
          if (node.kind === 'tree' || node.kind === 'palm' || node.kind === 'rock') {
            const radius = node.kind === 'tree' ? 0.72 : node.kind === 'rock' ? 0.85 : 0.52;
            if (Math.hypot(nx - node.x, nz - node.z) < radius) {
              blocked = true;
              break;
            }
          }
        }
      }

      if (!blocked) {
        this.pos.x = nx;
        this.pos.z = nz;
      }
      this.bobPhase += dt * (sprinting ? 12 : 8);
    }

    const newGround = Math.max(WATER_LEVEL - 0.85, getTerrainHeight(this.pos.x, this.pos.z, this.seed));
    if (!this.onGround) {
      this.velY -= 17.5 * dt;
      this.pos.y += this.velY * dt;
      if (this.pos.y > this.maxFallY) this.maxFallY = this.pos.y;
      if (this.pos.y <= newGround) {
        const dropHeight = this.maxFallY - newGround;
        if (dropHeight > 5.4 && !inWater) {
          this.callbacks.onFallDamage(Math.round((dropHeight - 4.8) * 8));
        }
        this.pos.y = newGround;
        this.velY = 0;
        this.onGround = true;
        this.maxFallY = newGround;
      }
    } else {
      this.pos.y = newGround;
      this.maxFallY = newGround;
    }

    const eyeBob = wantsMove && this.onGround ? Math.sin(this.bobPhase) * 0.045 : 0;
    this.camera.position.set(this.pos.x, this.pos.y + 1.68 + eyeBob, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const t = 1 - this.swingTimer / 0.32;
      const swingCurve = Math.sin(t * Math.PI);
      this.viewModelGroup.rotation.set(-swingCurve * 0.95, swingCurve * 0.25, swingCurve * 0.2);
      this.viewModelGroup.position.set(
        0.32 - swingCurve * 0.08,
        -0.28 - swingCurve * 0.06,
        -0.45 - swingCurve * 0.14,
      );
    } else {
      this.viewModelGroup.rotation.set(0, 0, 0);
      this.viewModelGroup.position.set(
        0.32 + Math.cos(this.bobPhase * 0.5) * 0.012,
        -0.28 + Math.abs(Math.sin(this.bobPhase)) * 0.014,
        -0.45,
      );
    }

    if (this.buildGhostGroup && this.buildPreviewKind) {
      const gx = this.pos.x - Math.sin(this.yaw) * 3.2;
      const gz = this.pos.z - Math.cos(this.yaw) * 3.2;
      const gy = getTerrainHeight(gx, gz, this.seed);
      this.buildGhostGroup.position.set(gx, gy, gz);
      this.buildGhostGroup.rotation.y = this.yaw;
      this.buildGhostValid = gy > WATER_LEVEL + 0.1;
      const colorHex = this.buildGhostValid ? 0x40c057 : 0xfa5252;
      this.buildGhostGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(colorHex);
        }
      });
    }

    this.updateChunks(false);
    this.callbacks.onPositionUpdate(this.pos.x, this.pos.y, this.pos.z, this.yaw, inWater);

    const now = performance.now();
    if (now - this.lastEmitTime > 85) {
      this.lastEmitTime = now;
      this.callbacks.onEmitMove({
        x: this.pos.x,
        y: this.pos.y,
        z: this.pos.z,
        yaw: this.yaw,
        pitch: this.pitch,
        heldItem: this.heldItem,
        actionState:
          this.swingTimer > 0 ? 'swing' : sprinting ? 'sprint' : wantsMove ? 'walk' : 'idle',
      });
    }
  }

  private updateEntitiesInterpolation(dt: number, elapsed: number): void {
    for (const entry of this.remotePlayers.values()) {
      entry.group.position.x = THREE.MathUtils.damp(entry.group.position.x, entry.tx, 10, dt);
      entry.group.position.y = THREE.MathUtils.damp(entry.group.position.y, entry.ty, 10, dt);
      entry.group.position.z = THREE.MathUtils.damp(entry.group.position.z, entry.tz, 10, dt);
      entry.group.rotation.y = entry.tyaw + Math.PI;

      const moving = entry.data.actionState === 'walk' || entry.data.actionState === 'sprint';
      const amp = moving ? 0.55 : 0;
      const legL = entry.group.getObjectByName('legL');
      const legR = entry.group.getObjectByName('legR');
      const armR = entry.group.getObjectByName('armR');
      if (legL && legR) {
        legL.rotation.x = Math.sin(elapsed * 9) * amp;
        legR.rotation.x = -Math.sin(elapsed * 9) * amp;
      }
      if (armR) {
        armR.rotation.x =
          entry.data.actionState === 'swing'
            ? Math.sin(elapsed * 18) * 1.1
            : -Math.sin(elapsed * 9) * amp * 0.7;
      }
    }

    for (const entry of this.wildlifeMeshes.values()) {
      entry.group.position.x = THREE.MathUtils.damp(entry.group.position.x, entry.tx, 8, dt);
      entry.group.position.y = THREE.MathUtils.damp(entry.group.position.y, entry.ty, 8, dt);
      entry.group.position.z = THREE.MathUtils.damp(entry.group.position.z, entry.tz, 8, dt);
      entry.group.rotation.y = entry.tyaw;

      const speed = entry.data.state === 'chase' || entry.data.state === 'flee' ? 14 : 6;
      for (let i = 0; i < 4; i++) {
        const leg = entry.group.getObjectByName(`leg_${i}`);
        if (leg) {
          leg.rotation.x = Math.sin(elapsed * speed + (i % 2 === 0 ? 0 : Math.PI)) * 0.45;
        }
      }
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(0.1, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;

      if (!this.isPlaying) {
        const angle = elapsed * 0.14;
        const cx = Math.cos(angle) * 14;
        const cz = Math.sin(angle) * 14;
        const cy = getTerrainHeight(cx, cz, this.seed) + 5.0;
        this.camera.position.set(cx, cy, cz);
        this.camera.lookAt(0, getTerrainHeight(0, 0, this.seed) + 1.6, 0);
      } else if (!this.isDead) {
        this.updatePlayerPhysics(dt);
        if (elapsed - this.lastTargetCheck > 0.08) {
          this.lastTargetCheck = elapsed;
          this.evaluateTarget();
        }
      }

      this.updateEntitiesInterpolation(dt, elapsed);
      this.updateAtmosphere(dt, elapsed);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('pointerlockchange', this.onPointerLock);
    document.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onCanvasMouseDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    for (const chunk of this.chunks.values()) disposeTerrainChunk(chunk);
    this.chunks.clear();
    for (const p of this.burstParticles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.burstParticles = [];
    this.burstGeo.dispose();
    this.rainGeo.dispose();
    this.starGeo.dispose();
    this.geos.dispose();
    this.mats.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
