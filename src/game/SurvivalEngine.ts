import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CHUNK_SIZE,
  DroppedItem,
  GameSettings,
  GraphicsQuality,
  ItemId,
  ITEMS,
  RemotePlayerState,
  StructureKind,
  WATER_LEVEL,
  WeatherType,
  WildlifeEntity,
  WorldBoat,
  WorldNode,
  WorldStructure,
  canToolHarvestNode,
  generateChunkNodes,
  getHarvestDamage,
  getNodeMaxHp,
  getTerrainHeight,
} from '../shared/survivalTypes';
import { SurvivalSoundEngine } from './soundEngine';
import {
  ProceduralMaterials,
  SharedGeometries,
  TerrainChunk,
  buildBoatGroup,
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
  type: 'node' | 'structure' | 'drop' | 'wildlife' | 'player' | 'water' | 'build' | 'boat';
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
  onEmitBoatPlace: (x: number, z: number, yaw: number) => void;
  onEmitBoatBoard: (boatId: string) => void;
  onEmitBoatDrive: (boatId: string, x: number, z: number, yaw: number, speed: number) => void;
  onEmitBoatExit: (boatId: string) => void;
  onBoatSeatChange: (role: 'driver' | 'passenger' | null) => void;
  onUseConsumable: (itemId: ItemId) => void;
  onStatusToast: (msg: string) => void;
  onFpsUpdate?: (fps: number) => void;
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
const _zenithDay = new THREE.Color(0x2d74b8);
const _zenithSunset = new THREE.Color(0x4b4276);
const _zenithNight = new THREE.Color(0x040912);
const _zenithRain = new THREE.Color(0x324348);

const _cloudDay = new THREE.Color(0xf6f8fa);
const _cloudSunset = new THREE.Color(0xf2b38c);
const _cloudNight = new THREE.Color(0x1b2738);
const _cloudRain = new THREE.Color(0x637375);

interface CloudCluster {
  mesh: THREE.Mesh;
  ox: number;
  oz: number;
  oy: number;
  speed: number;
}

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
  private moonLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private skyDome: THREE.Mesh;
  private skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uMoonDir: { value: THREE.Vector3 };
    uNightFactor: { value: number };
  };
  private sunOrb: THREE.Mesh;
  private sunHalo: THREE.Mesh;
  private moonOrb: THREE.Mesh;
  private starPoints: THREE.Points;
  private starGeo: THREE.BufferGeometry;
  private starUniforms: {
    uTime: { value: number };
    uOpacity: { value: number };
  };
  private cloudMat: THREE.MeshStandardMaterial;
  private cloudGeos: THREE.BufferGeometry[] = [];
  private cloudClusters: CloudCluster[] = [];

  private chunks = new Map<string, TerrainChunk>();
  private depletedNodes = new Set<string>();
  private localNodeHp = new Map<string, number>();

  private structureMeshes = new Map<string, { data: WorldStructure; group: THREE.Group }>();
  private dropMeshes = new Map<string, { data: DroppedItem; group: THREE.Group }>();
  private boatMeshes = new Map<
    string,
    { data: WorldBoat; group: THREE.Group; tx: number; tz: number; tyaw: number }
  >();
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
  private boatPreviewActive = false;
  private buildGhostGroup: THREE.Group | null = null;
  private buildGhostValid = false;

  private seatedBoatId: string | null = null;
  private seatedRole: 'driver' | 'passenger' | null = null;
  private lastBoatDriveEmit = 0;

  private seed = 482719;
  private worldTime = 9.0;
  private weather: WeatherType = 'clear';
  private localPlayerId = '';
  private localAllyIds = new Set<string>();
  private isPlaying = false;
  private isDead = false;
  private uiBlocked = false;
  private godMode = false;
  private flyMode = false;

  private graphicsQuality: GraphicsQuality = 'balanced';
  private shadowsEnabled = true;
  private showFps = false;
  private lookSensitivity = 1.0;
  private chunkRadius = 3;
  private chunkGrassMax = 38;
  private chunksPending = false;

  private pos = new THREE.Vector3(0, 2.5, 0);
  private velY = 0;
  private onGround = true;
  private wasInWater = false;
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
  private fpsFrames = 0;
  private fpsAccum = 0;
  private shadowFrameToggle = false;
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

    const isMobileLike =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900);
    this.graphicsQuality = this.isSoftwareGl || isMobileLike ? 'balanced' : 'balanced';

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !isMobileLike,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bd0cb);
    this.fog = new THREE.FogExp2(0x9bd0cb, 0.0058);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      72,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.12,
      340,
    );
    this.scene.add(this.camera);

    this.skyUniforms = {
      uZenith: { value: new THREE.Color(0x2d74b8) },
      uHorizon: { value: new THREE.Color(0x9bd0cb) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
      uMoonDir: { value: new THREE.Vector3(-0.4, -0.7, -0.3).normalize() },
      uNightFactor: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform float uNightFactor;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float factor = pow(h, 0.55);
          vec3 col = mix(uHorizon, uZenith, factor);

          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          float sunGlow = pow(sunDot, 16.0) * 0.45 + pow(sunDot, 120.0) * 0.65;
          col += vec3(1.0, 0.86, 0.62) * sunGlow * (1.0 - uNightFactor);

          float moonDot = max(0.0, dot(dir, normalize(uMoonDir)));
          float moonGlow = pow(moonDot, 36.0) * 0.25 + pow(moonDot, 180.0) * 0.45;
          col += vec3(0.7, 0.82, 1.0) * moonGlow * uNightFactor;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(285, 24, 16), skyMat);
    this.scene.add(this.skyDome);

    this.hemiLight = new THREE.HemisphereLight(0xa5d8ff, 0x3b4d2b, 0.8);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d0, 1.75);
    this.sunLight.position.set(24, 38, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = this.isSoftwareGl ? 512 : 1024;
    this.sunLight.shadow.mapSize.height = this.isSoftwareGl ? 512 : 1024;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 128;
    const d = 46;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.024;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.moonLight = new THREE.DirectionalLight(0x9bb8e8, 0.0);
    this.moonLight.position.set(-24, 32, -18);
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // Sun orb + soft corona halo
    this.sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(7.2, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xfff3bf, fog: false }),
    );
    this.sunHalo = new THREE.Mesh(
      new THREE.SphereGeometry(12.2, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xffd8a8, transparent: true, opacity: 0.28, fog: false }),
    );
    this.sunOrb.add(this.sunHalo);
    this.scene.add(this.sunOrb);

    // Moon orb with gentle lunar shading shader
    this.moonOrb = new THREE.Mesh(
      new THREE.SphereGeometry(5.6, 16, 14),
      new THREE.ShaderMaterial({
        fog: false,
        vertexShader: `
          varying vec3 vNorm;
          varying vec3 vPos;
          void main() {
            vNorm = normalize(normal);
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vNorm;
          varying vec3 vPos;
          void main() {
            float shade = smoothstep(-0.35, 0.75, dot(vNorm, normalize(vec3(0.55, 0.45, 0.65))));
            float maria = sin(vPos.x * 0.9 + 1.2) * cos(vPos.y * 1.1 - 0.5) * 0.12;
            vec3 col = mix(vec3(0.52, 0.6, 0.72), vec3(0.92, 0.95, 1.0), shade) - maria;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    this.scene.add(this.moonOrb);

    // 3D volumetric-style puffy cloud belt high above mainland & sea
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf6f8fa,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88,
      fog: false,
    });
    const puffGeo = new THREE.DodecahedronGeometry(1, 1);
    const puffObj = new THREE.Object3D();
    for (let i = 0; i < 16; i++) {
      const puffs = 3 + (i % 3);
      const puffParts: THREE.BufferGeometry[] = [];
      for (let p = 0; p < puffs; p++) {
        const rx = (p - (puffs - 1) / 2) * 5.2;
        const rz = ((p % 2) - 0.5) * 3.4;
        const ry = p === 1 ? 1.4 : 0;
        const sx = 5.4 + ((i + p) % 3) * 1.8;
        const sy = 2.2 + (p % 2) * 0.9;
        const sz = 4.2 + ((i * 2 + p) % 3) * 1.4;
        puffObj.position.set(rx, ry, rz);
        puffObj.scale.set(sx, sy, sz);
        puffObj.updateMatrix();
        const part = puffGeo.clone();
        part.applyMatrix4(puffObj.matrix);
        puffParts.push(part);
      }
      const mergedCloudGeo = mergeGeometries(puffParts, false) ?? puffParts[0].clone();
      puffParts.forEach((part) => part.dispose());
      this.cloudGeos.push(mergedCloudGeo);

      const cloudMesh = new THREE.Mesh(mergedCloudGeo, this.cloudMat);
      const ox = ((i % 4) - 1.5) * 85 + ((i * 31) % 45) - 22;
      const oz = (Math.floor(i / 4) - 1.5) * 85 + ((i * 19) % 45) - 22;
      const oy = 56 + (i % 5) * 4.5;
      cloudMesh.position.set(ox, oy, oz);
      this.scene.add(cloudMesh);
      this.cloudClusters.push({ mesh: cloudMesh, ox, oz, oy, speed: 1.4 + (i % 4) * 0.45 });
    }
    puffGeo.dispose();

    // Twinkling night starfield shader
    const starCount = 340;
    const starPos = new Float32Array(starCount * 3);
    const starPhase = new Float32Array(starCount);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = 0.05 + Math.random() * Math.PI * 0.43;
      const r = 242;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      starPos[i * 3 + 1] = Math.sin(phi) * r + 10;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
      starPhase[i] = Math.random() * Math.PI * 2;
    }
    this.starGeo = new THREE.BufferGeometry();
    this.starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
    this.starUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };
    this.starPoints = new THREE.Points(
      this.starGeo,
      new THREE.ShaderMaterial({
        uniforms: this.starUniforms,
        transparent: true,
        depthWrite: false,
        fog: false,
        vertexShader: `
          attribute float aPhase;
          uniform float uTime;
          varying float vTwinkle;
          void main() {
            vTwinkle = 0.55 + 0.45 * sin(uTime * 2.4 + aPhase * 3.0);
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = (2.1 + vTwinkle * 1.4);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform float uOpacity;
          varying float vTwinkle;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float alpha = smoothstep(0.5, 0.1, d) * vTwinkle * uOpacity;
            gl_FragColor = vec4(0.95, 0.97, 1.0, alpha);
          }
        `,
      }),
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
    window.addEventListener('pointerdown', this.onAudioGesture, { passive: true });
    window.addEventListener('touchstart', this.onAudioGesture, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLock);
    document.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onCanvasMouseDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onAudioGesture = (): void => {
    if (this.isPlaying) {
      this.sound.init();
    }
  };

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
    const sens = 0.0022 * this.lookSensitivity;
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

  public respawnAtPosition(x: number, y: number, z: number): void {
    this.isDead = false;
    this.pos.set(x, y, z);
    this.velY = 0;
    this.onGround = true;
    this.maxFallY = y;
    this.updateChunks(true);
  }

  public respawnAtCamp(): void {
    const y = getTerrainHeight(0, 0, this.seed);
    this.respawnAtPosition(0, y, 0);
  }

  public setGodMode(enabled: boolean): void {
    this.godMode = enabled;
  }

  public setFlyMode(enabled: boolean): void {
    this.flyMode = enabled;
    this.velY = 0;
    if (!enabled) {
      this.maxFallY = this.pos.y;
    }
  }

  public leaveWorld(): void {
    this.isPlaying = false;
    this.isDead = false;
    this.godMode = false;
    this.flyMode = false;
    this.seatedBoatId = null;
    this.seatedRole = null;
    this.buildPreviewKind = null;
    this.boatPreviewActive = false;
    this.keys = {};
    this.touchMove = { x: 0, y: 0 };
    this.touchSprint = false;
    this.sound.setActive(false);
    this.exitPointerLock();
  }

  public applySettings(settings: GameSettings): void {
    const chunkNeedsRebuild =
      this.graphicsQuality !== settings.quality || this.shadowsEnabled !== settings.shadows;

    this.graphicsQuality = settings.quality;
    this.shadowsEnabled = settings.shadows;
    this.showFps = Boolean(settings.showFps);
    this.lookSensitivity = Math.max(0.4, Math.min(2.2, settings.lookSensitivity || 1.0));
    if (!this.showFps) {
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    const maxDpr =
      settings.quality === 'performance' ? 1 : settings.quality === 'balanced' ? 1.5 : 2;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr),
    );
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);

    const targetFar =
      settings.quality === 'performance' ? 300 : settings.quality === 'balanced' ? 320 : 350;
    if (this.camera.far !== targetFar) {
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }

    const useShadows = !this.isSoftwareGl && settings.shadows && settings.quality !== 'performance';
    this.renderer.shadowMap.enabled = useShadows;
    this.sunLight.castShadow = useShadows;
    const nextMapSize = this.isSoftwareGl ? 512 : settings.quality === 'ultra' ? 2048 : 1024;
    if (this.sunLight.shadow.mapSize.width !== nextMapSize) {
      this.sunLight.shadow.mapSize.width = nextMapSize;
      this.sunLight.shadow.mapSize.height = nextMapSize;
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;

    this.chunkRadius = settings.quality === 'performance' ? 2 : 3;
    this.chunkGrassMax =
      settings.quality === 'performance' ? 18 : settings.quality === 'balanced' ? 38 : 64;

    if (chunkNeedsRebuild) {
      for (const chunk of this.chunks.values()) {
        this.scene.remove(chunk.group);
        disposeTerrainChunk(chunk);
      }
      this.chunks.clear();
      this.lastChunkKey = '';
      this.updateChunks(true);
    }
  }

  public setTouchMove(x: number, y: number, sprint: boolean): void {
    this.touchMove.x = x;
    this.touchMove.y = y;
    this.touchSprint = sprint;
  }

  public addLookDelta(dx: number, dy: number): void {
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;
    const sens = 0.0045 * this.lookSensitivity;
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.42, 1.42);
  }

  public setSprinting(sprint: boolean): void {
    this.isSprinting = sprint;
  }

  public triggerJump(): void {
    if (!this.isPlaying || this.uiBlocked || this.isDead) return;
    if (this.flyMode) {
      this.pos.y += 1.4;
      return;
    }
    if (this.onGround) {
      if (this.godMode || this.callbacks.onStaminaUse(8)) {
        this.velY = 6.2;
        this.onGround = false;
      }
    }
  }

  public setHeldItem(itemId: ItemId | null): void {
    if (this.heldItem === itemId) return;
    this.heldItem = itemId;
    this.rebuildViewModel();
    if (itemId === 'wooden_boat') {
      this.setBoatPreview(true);
    } else if (this.boatPreviewActive) {
      this.setBoatPreview(false);
    }
    if (this.isPlaying && !this.isDead) {
      this.evaluateTarget();
    }
  }

  public teleportTo(x: number, y: number, z: number): void {
    this.seatedBoatId = null;
    this.seatedRole = null;
    this.callbacks.onBoatSeatChange(null);
    this.pos.set(x, y, z);
    this.velY = 0;
    this.onGround = true;
    this.maxFallY = y;
    this.updateChunks(true);
  }

  public exitBoat(): void {
    if (!this.seatedBoatId) return;
    const boatId = this.seatedBoatId;
    this.callbacks.onEmitBoatExit(boatId);
    this.seatedBoatId = null;
    this.seatedRole = null;
    this.callbacks.onBoatSeatChange(null);
    const groundY = Math.max(WATER_LEVEL - 0.35, getTerrainHeight(this.pos.x, this.pos.z, this.seed));
    this.pos.y = groundY + 0.15;
    this.velY = 0;
    this.onGround = true;
  }

  public setBoatPreview(active: boolean): void {
    this.boatPreviewActive = active;
    if (active) {
      this.buildPreviewKind = null;
    }
    if (this.buildGhostGroup) {
      this.scene.remove(this.buildGhostGroup);
      this.buildGhostGroup = null;
    }
    if (!active) return;

    const previewMat = new THREE.MeshBasicMaterial({
      color: 0x40c057,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
    });
    const ghost = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 3.2), previewMat);
    hull.position.y = 0.22;
    const ama = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 2.3), previewMat);
    ama.position.set(1.4, 0.16, 0);
    ghost.add(hull, ama);
    this.buildGhostGroup = ghost;
    this.scene.add(ghost);
  }

  public setBuildPreview(kind: StructureKind | null): void {
    this.buildPreviewKind = kind;
    this.boatPreviewActive = false;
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
    } else if (this.heldItem === 'coconut_bidon' || this.heldItem === 'coconut') {
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), this.mats.coconut);
      nut.position.set(0, 0.06, -0.1);
      this.viewModelGroup.add(nut);
    } else if (this.heldItem === 'banana') {
      const fruit = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.19, 6), this.mats.bananaFruit);
      fruit.rotation.z = 0.45;
      fruit.rotation.x = -0.35;
      fruit.position.set(0, 0.08, -0.1);
      this.viewModelGroup.add(fruit);
    } else if (this.heldItem === 'cooked_meat') {
      const steak = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.06, 0.11),
        new THREE.MeshStandardMaterial({ color: 0x7c4324, roughness: 0.65 }),
      );
      steak.position.set(0, 0.06, -0.1);
      this.viewModelGroup.add(steak);
    } else if (this.heldItem === 'herbal_brew') {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.055, 0.09, 8), this.mats.coconut);
      bowl.position.set(0, 0.06, -0.1);
      const tea = new THREE.Mesh(new THREE.CircleGeometry(0.068, 8), this.mats.foliageLush);
      tea.rotation.x = -Math.PI / 2;
      tea.position.set(0, 0.106, -0.1);
      this.viewModelGroup.add(bowl, tea);
    } else if (this.heldItem === 'charcoal') {
      const coal = new THREE.Mesh(new THREE.DodecahedronGeometry(0.065, 0), this.mats.flint);
      coal.position.set(0, 0.06, -0.09);
      this.viewModelGroup.add(coal);
    } else if (this.heldItem === 'wooden_boat') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.28), this.mats.boatWood);
      hull.position.set(0, 0.07, -0.14);
      hull.rotation.y = 0.28;
      const ama = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6), this.mats.bamboo);
      ama.rotation.x = Math.PI / 2;
      ama.rotation.z = 0.28;
      ama.position.set(0.09, 0.06, -0.14);
      this.viewModelGroup.add(hull, ama);
    }
  }

  public initWorld(payload: {
    playerId: string;
    seed: number;
    spawnX?: number;
    spawnY?: number;
    spawnZ?: number;
    spawnYaw?: number;
    savedGodMode?: boolean;
    worldTime: number;
    weather: WeatherType;
    depletedNodes: string[];
    structures: WorldStructure[];
    droppedItems: DroppedItem[];
    wildlife: WildlifeEntity[];
    boats?: WorldBoat[];
    players: RemotePlayerState[];
  }): void {
    this.sound.init();
    this.sound.setActive(true);
    this.localPlayerId = payload.playerId;
    this.seed = payload.seed;
    this.worldTime = payload.worldTime;
    this.weather = payload.weather;
    this.isPlaying = true;
    this.isDead = false;
    this.godMode = Boolean(payload.savedGodMode);
    this.flyMode = false;
    this.seatedBoatId = null;
    this.seatedRole = null;

    this.depletedNodes = new Set(payload.depletedNodes);

    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
      disposeTerrainChunk(chunk);
    }
    this.chunks.clear();
    this.lastChunkKey = '';

    const sx = payload.spawnX ?? 0;
    const sz = payload.spawnZ ?? 0;
    const sy = payload.spawnY ?? getTerrainHeight(sx, sz, this.seed);
    this.pos.set(sx, sy, sz);
    this.yaw = payload.spawnYaw ?? 0;
    this.maxFallY = this.pos.y;
    this.updateChunks(true);

    for (const entry of this.structureMeshes.values()) this.scene.remove(entry.group);
    this.structureMeshes.clear();
    payload.structures.forEach((s) => this.addOrUpdateStructure(s));

    for (const entry of this.dropMeshes.values()) this.scene.remove(entry.group);
    this.dropMeshes.clear();
    payload.droppedItems.forEach((d) => this.addDrop(d));

    for (const entry of this.boatMeshes.values()) this.scene.remove(entry.group);
    this.boatMeshes.clear();
    (payload.boats ?? []).forEach((b) => this.addOrUpdateBoat(b));

    for (const entry of this.remotePlayers.values()) this.scene.remove(entry.group);
    this.remotePlayers.clear();
    this.syncTick({
      worldTime: payload.worldTime,
      weather: payload.weather,
      players: payload.players,
      wildlife: payload.wildlife,
      boats: payload.boats,
    });
  }

  public addOrUpdateBoat(boat: WorldBoat): void {
    const existing = this.boatMeshes.get(boat.id);
    if (!existing) {
      const group = buildBoatGroup(boat, this.mats, this.isSoftwareGl);
      this.scene.add(group);
      this.boatMeshes.set(boat.id, {
        data: boat,
        group,
        tx: boat.x,
        tz: boat.z,
        tyaw: boat.yaw,
      });
    } else {
      existing.data = boat;
      if (this.seatedBoatId !== boat.id || this.seatedRole !== 'driver') {
        existing.tx = boat.x;
        existing.tz = boat.z;
        existing.tyaw = boat.yaw;
      }
    }
    this.refreshLocalBoatSeat();
  }

  public removeBoat(boatId: string): void {
    const existing = this.boatMeshes.get(boatId);
    if (existing) {
      this.scene.remove(existing.group);
      this.boatMeshes.delete(boatId);
    }
    if (this.seatedBoatId === boatId) {
      this.seatedBoatId = null;
      this.seatedRole = null;
      this.callbacks.onBoatSeatChange(null);
    }
  }

  private refreshLocalBoatSeat(): void {
    let nextBoatId: string | null = null;
    let nextRole: 'driver' | 'passenger' | null = null;
    for (const [id, entry] of this.boatMeshes) {
      if (entry.data.driverId === this.localPlayerId) {
        nextBoatId = id;
        nextRole = 'driver';
        break;
      }
      if (entry.data.passengerId === this.localPlayerId) {
        nextBoatId = id;
        nextRole = 'passenger';
        break;
      }
    }
    if (nextBoatId !== this.seatedBoatId || nextRole !== this.seatedRole) {
      this.seatedBoatId = nextBoatId;
      this.seatedRole = nextRole;
      this.callbacks.onBoatSeatChange(nextRole);
    }
  }

  public syncTick(payload: {
    worldTime: number;
    weather: WeatherType;
    players: RemotePlayerState[];
    wildlife: WildlifeEntity[];
    boats?: WorldBoat[];
  }): void {
    this.worldTime = payload.worldTime;
    this.weather = payload.weather;

    if (payload.boats) {
      const seenBoats = new Set<string>();
      for (const b of payload.boats) {
        seenBoats.add(b.id);
        this.addOrUpdateBoat(b);
      }
      for (const id of this.boatMeshes.keys()) {
        if (!seenBoats.has(id)) {
          this.removeBoat(id);
        }
      }
    }

    const me = payload.players.find((p) => p.id === this.localPlayerId);
    this.localAllyIds = new Set(me?.allyIds ?? []);

    const seenPlayers = new Set<string>();
    for (const p of payload.players) {
      if (p.id === this.localPlayerId) continue;
      seenPlayers.add(p.id);
      const isAlly = this.localAllyIds.has(p.id);
      const isSleeping = Boolean(p.isSleeping);
      const godMode = Boolean(p.godMode);
      const existing = this.remotePlayers.get(p.id);
      if (!existing) {
        const group = buildRemotePlayerGroup(
          p.name,
          p.color,
          isAlly,
          p.hp,
          p.isAdmin,
          this.isSoftwareGl,
          isSleeping,
          godMode,
        );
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
        updateRemotePlayerVisuals(
          existing.group,
          p.name,
          p.color,
          isAlly,
          p.hp,
          p.heldItem,
          p.isAdmin,
          isSleeping,
          godMode,
        );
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
        const group = buildWildlifeGroup(w.kind, this.mats, this.isSoftwareGl);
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

    if (this.boatPreviewActive && this.buildGhostGroup) {
      if (!this.buildGhostValid) {
        this.callbacks.onStatusToast('Aim at ocean or river shoreline to launch canoe.');
        return;
      }
      if (!this.callbacks.onConsumeItem('wooden_boat', 1)) {
        this.setBoatPreview(false);
        return;
      }
      const gx = this.buildGhostGroup.position.x;
      const gz = this.buildGhostGroup.position.z;
      this.callbacks.onEmitBoatPlace(gx, gz, this.yaw);
      this.sound.playSplash();
      this.setBoatPreview(false);
      return;
    }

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

    if (this.heldItem && ITEMS[this.heldItem]?.consumable) {
      this.callbacks.onUseConsumable(this.heldItem);
      this.swingTimer = 0.28;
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
      const found = this.findNodeById(target.id);
      if (!found) return;
      const { node, mesh } = found;

      if (!canToolHarvestNode(node.kind, this.heldItem)) {
        this.sound.playRustle();
        this.callbacks.onStatusToast(
          node.kind === 'rock'
            ? 'Equip a Stone Axe or Blade — bare hands cannot chip boulders!'
            : 'Equip a Stone Axe or Blade — bare hands cannot cut trees or bamboo!',
        );
        return;
      }

      if (!this.callbacks.onStaminaUse(4)) return;

      if (node.kind === 'rock') {
        this.sound.playRockHit();
        this.spawnHitBurst(node.x, node.y + 0.6, node.z, 0xadb5bd);
      } else if (node.kind === 'bush' || node.kind === 'stick_pile' || node.kind === 'stone_pile') {
        this.sound.playRustle();
        this.spawnHitBurst(
          node.x,
          node.y + 0.4,
          node.z,
          node.kind === 'stone_pile' ? 0xadb5bd : 0x69db7c,
        );
      } else {
        this.sound.playChop();
        this.spawnHitBurst(node.x, node.y + 1.1, node.z, 0xc9965b);
      }

      mesh.rotation.z = 0.06;
      window.setTimeout(() => {
        mesh.rotation.z = 0;
      }, 90);

      const dmg = getHarvestDamage(node.kind, this.heldItem);
      const maxHp = getNodeMaxHp(node.kind);
      const curHp = this.localNodeHp.get(node.id) ?? maxHp;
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

    if (this.seatedBoatId) {
      this.exitBoat();
      this.sound.playSplash();
      return;
    }

    const target = this.currentTarget;
    if (!target) return;

    if (target.type === 'boat' && target.id) {
      this.callbacks.onEmitBoatBoard(target.id);
      this.sound.playSplash();
      return;
    }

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
          found.node.kind === 'stone_pile' ||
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
    if (!force && key === this.lastChunkKey && !this.chunksPending) return;
    this.lastChunkKey = key;

    const radius = this.chunkRadius;
    const useShadows =
      !this.isSoftwareGl && this.shadowsEnabled && this.graphicsQuality !== 'performance';
    const wanted = new Set<string>();
    const missing: Array<{ cx: number; cz: number; ck: string; distSq: number }> = [];

    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const ck = `${cx}_${cz}`;
        wanted.add(ck);
        if (!this.chunks.has(ck)) {
          missing.push({ cx, cz, ck, distSq: dx * dx + dz * dz });
        }
      }
    }

    if (missing.length > 1) {
      missing.sort((a, b) => a.distSq - b.distSq);
    }
    const budget = force ? missing.length : 2;
    const buildCount = Math.min(missing.length, budget);
    for (let i = 0; i < buildCount; i++) {
      const { cx, cz, ck } = missing[i];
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
        { grassMax: this.chunkGrassMax, enableShadows: useShadows },
      );
      this.chunks.set(ck, chunk);
      this.scene.add(chunk.group);
    }
    this.chunksPending = missing.length > buildCount;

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
    const moonAngle = sunAngle + Math.PI;
    const isDay = this.worldTime >= 5.5 && this.worldTime <= 19.0;
    const daySin = Math.max(0, Math.sin(sunAngle));
    const nightSin = Math.max(0, Math.sin(moonAngle));
    const nightFactor = isDay ? Math.max(0, 1 - daySin * 3.0) : 1.0;

    if (this.weather === 'rain') {
      this.skyUniforms.uHorizon.value.lerp(_skyRain, 0.06);
      this.skyUniforms.uZenith.value.lerp(_zenithRain, 0.06);
      this.fog.density = THREE.MathUtils.damp(this.fog.density, 0.0135, 1.5, dt);
    } else if (isDay) {
      const duskFactor = Math.max(0, 1 - daySin * 2.1);
      this.skyUniforms.uHorizon.value.copy(_skyDay).lerp(_skySunset, duskFactor * 0.72);
      this.skyUniforms.uZenith.value.copy(_zenithDay).lerp(_zenithSunset, duskFactor * 0.75);
      this.fog.density = THREE.MathUtils.damp(this.fog.density, 0.0052, 1.5, dt);
    } else {
      this.skyUniforms.uHorizon.value.lerp(_skyNight, 0.06);
      this.skyUniforms.uZenith.value.lerp(_zenithNight, 0.06);
      this.fog.density = THREE.MathUtils.damp(this.fog.density, 0.0115, 1.5, dt);
    }

    this.skyUniforms.uNightFactor.value = THREE.MathUtils.damp(
      this.skyUniforms.uNightFactor.value,
      nightFactor,
      2.5,
      dt,
    );

    const sunDirX = Math.cos(sunAngle) * 0.85;
    const sunDirY = Math.sin(sunAngle) * 0.85;
    const sunDirZ = 0.34;
    this.skyUniforms.uSunDir.value.set(sunDirX, sunDirY, sunDirZ).normalize();

    const moonDirX = Math.cos(moonAngle) * 0.85;
    const moonDirY = Math.sin(moonAngle) * 0.85;
    const moonDirZ = -0.32;
    this.skyUniforms.uMoonDir.value.set(moonDirX, moonDirY, moonDirZ).normalize();

    (this.scene.background as THREE.Color).copy(this.skyUniforms.uHorizon.value);
    this.fog.color.copy(this.skyUniforms.uHorizon.value);
    this.skyDome.position.copy(this.camera.position);

    const weatherDim = this.weather === 'rain' ? 0.48 : this.weather === 'overcast' ? 0.75 : 1.0;
    this.sunLight.intensity = (0.18 + daySin * 1.82) * weatherDim;
    this.moonLight.intensity = (isDay ? 0 : 0.28 + nightSin * 0.34) * (this.weather === 'rain' ? 0.4 : 1.0);
    this.hemiLight.intensity = (0.36 + daySin * 0.58) * weatherDim;

    this.sunLight.position.set(
      this.pos.x + Math.cos(sunAngle) * 44,
      this.pos.y + Math.max(9, Math.sin(sunAngle) * 48),
      this.pos.z + 22,
    );
    this.sunLight.target.position.copy(this.pos);
    this.sunLight.target.updateMatrixWorld();

    this.moonLight.position.set(
      this.pos.x + Math.cos(moonAngle) * 40,
      this.pos.y + Math.max(10, Math.sin(moonAngle) * 42),
      this.pos.z - 20,
    );
    this.moonLight.target.position.copy(this.pos);
    this.moonLight.target.updateMatrixWorld();

    // Update Sun, Moon & Twinkling Stars
    this.sunOrb.visible = sunDirY > -0.05 && this.weather !== 'rain';
    this.sunOrb.position.set(
      this.pos.x + this.skyUniforms.uSunDir.value.x * 225,
      this.pos.y + this.skyUniforms.uSunDir.value.y * 225,
      this.pos.z + this.skyUniforms.uSunDir.value.z * 225,
    );

    this.moonOrb.visible = moonDirY > -0.08 && this.weather !== 'rain';
    this.moonOrb.position.set(
      this.pos.x + this.skyUniforms.uMoonDir.value.x * 220,
      this.pos.y + this.skyUniforms.uMoonDir.value.y * 220,
      this.pos.z + this.skyUniforms.uMoonDir.value.z * 220,
    );

    this.starPoints.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.starUniforms.uTime.value = elapsed;
    this.starUniforms.uOpacity.value =
      this.weather === 'rain' ? 0.0 : nightFactor * 0.92;

    // Update drifting 3D cloud clusters tinted to sky phase
    if (this.weather === 'rain') {
      this.cloudMat.color.lerp(_cloudRain, 0.05);
      this.cloudMat.opacity = 0.72;
    } else if (!isDay) {
      this.cloudMat.color.lerp(_cloudNight, 0.05);
      this.cloudMat.opacity = 0.55;
    } else {
      const duskFactor = Math.max(0, 1 - daySin * 2.1);
      this.cloudMat.color.copy(_cloudDay).lerp(_cloudSunset, duskFactor * 0.65);
      this.cloudMat.opacity = 0.88;
    }
    const cloudSpan = 340;
    for (const c of this.cloudClusters) {
      c.ox += c.speed * dt;
      // Wrap smoothly relative to player so clouds always surround the horizon
      let wx = ((c.ox - this.pos.x + cloudSpan / 2) % cloudSpan + cloudSpan) % cloudSpan - cloudSpan / 2 + this.pos.x;
      let wz = ((c.oz - this.pos.z + cloudSpan / 2) % cloudSpan + cloudSpan) % cloudSpan - cloudSpan / 2 + this.pos.z;
      c.mesh.position.set(wx, c.oy, wz);
    }

    // Gentle ocean & river shader wave animation + texture pan
    this.mats.water.map?.offset.set(elapsed * 0.022, elapsed * 0.016);
    const waterShader = this.mats.water.userData.shader as
      | { uniforms?: { uTime?: { value: number }; uSunDir?: { value: THREE.Vector3 } } }
      | undefined;
    if (waterShader?.uniforms) {
      if (waterShader.uniforms.uTime) waterShader.uniforms.uTime.value = elapsed;
      if (waterShader.uniforms.uSunDir) {
        waterShader.uniforms.uSunDir.value.copy(this.skyUniforms.uSunDir.value);
      }
    }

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

    this.sound.updateAmbient(dt, this.worldTime, this.weather, this.isPlaying);
  }

  private evaluateTarget(): void {
    _vec3A.set(0, 0, -1).applyEuler(this.camera.rotation).normalize();
    const eyeX = this.camera.position.x;
    const eyeY = this.camera.position.y;
    const eyeZ = this.camera.position.z;

    if (this.seatedBoatId) {
      const boat = this.boatMeshes.get(this.seatedBoatId)?.data;
      const roleLabel = this.seatedRole === 'driver' ? 'Helmsman (WASD to Sail)' : 'Passenger Seat';
      const riders = (boat?.driverId ? 1 : 0) + (boat?.passengerId ? 1 : 0);
      this.commitTarget({
        type: 'boat',
        id: this.seatedBoatId,
        title: `Outrigger Canoe (${riders}/2 Riders)`,
        subtitle: `${roleLabel} · [E] Exit Canoe`,
        canInteract: true,
        canHit: false,
      });
      return;
    }

    if (this.boatPreviewActive) {
      this.commitTarget({
        type: 'build',
        title: 'Launch Outrigger Canoe',
        subtitle: 'Aim at river/sea & Click to launch · Switch slot to cancel',
        canInteract: true,
        canHit: true,
      });
      return;
    }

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

    // 0. Check 2-player Outrigger Canoes (5.0m)
    for (const [id, entry] of this.boatMeshes) {
      _vec3B.set(
        entry.group.position.x - eyeX,
        entry.group.position.y + 0.4 - eyeY,
        entry.group.position.z - eyeZ,
      );
      const dist = _vec3B.length();
      if (dist > 5.0) continue;
      _vec3B.divideScalar(dist);
      if (_vec3A.dot(_vec3B) > 0.78 && dist < bestScore) {
        bestScore = dist;
        const riders = (entry.data.driverId ? 1 : 0) + (entry.data.passengerId ? 1 : 0);
        const seatText = !entry.data.driverId
          ? '[E] Board Driver Seat'
          : !entry.data.passengerId
            ? '[E] Board Passenger Seat'
            : 'Boat Full (2/2 Riders)';
        bestTarget = {
          type: 'boat',
          id,
          title: `Outrigger Canoe (${riders}/2)`,
          subtitle: seatText,
          canInteract: riders < 2,
          canHit: false,
        };
      }
    }

    // 1. Check nearby Survivors (Allies vs Non-Allies vs Sleepers)
    for (const [id, entry] of this.remotePlayers) {
      if (entry.data.isDead) continue;
      const isSleeping = Boolean(entry.data.isSleeping);
      _vec3B.set(
        entry.group.position.x - eyeX,
        entry.group.position.y + (isSleeping ? 0.35 : 1.15) - eyeY,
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
          title: isSleeping
            ? `Sleeper · ${entry.data.name}`
            : isAlly
              ? `Ally · ${entry.data.name}`
              : `Survivor · ${entry.data.name}`,
          subtitle: isSleeping
            ? entry.data.godMode
              ? 'Offline Sleeper (Godmode Protected)'
              : 'Offline Sleeper · [Click] Attack'
            : isAlly
              ? 'Friendly Fire Protected (Cannot Hit)'
              : '[E] Invite to Ally · [Click] Attack',
          canInteract: !isAlly && !isSleeping,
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
              stone_pile: 'Loose River Stones',
              bamboo: 'Bamboo Clump',
              ruin_crate: 'Expedition Supply Crate',
            };
            const quick =
              node.kind === 'bush' ||
              node.kind === 'stick_pile' ||
              node.kind === 'stone_pile' ||
              node.kind === 'banana' ||
              node.kind === 'ruin_crate';
            const canHit = canToolHarvestNode(node.kind, this.heldItem);
            bestTarget = {
              type: 'node',
              id: node.id,
              title: labels[node.kind] || 'Resource',
              subtitle: quick
                ? 'Gather / Open [Click / E]'
                : canHit
                  ? 'Chop / Mine [Click]'
                  : 'Requires Stone Axe or Blade',
              canInteract: quick,
              canHit,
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

    // Seated inside 2-player Outrigger Canoe
    const seatedEntry = this.seatedBoatId ? this.boatMeshes.get(this.seatedBoatId) : undefined;
    if (seatedEntry && this.seatedRole) {
      if (this.seatedRole === 'driver') {
        const targetSpeed = forwardInput > 0.08 ? 11.2 : forwardInput < -0.08 ? -4.2 : 0;
        seatedEntry.data.speed = THREE.MathUtils.damp(seatedEntry.data.speed, targetSpeed, 4.0, dt);
        if (Math.abs(strafeInput) > 0.05) {
          seatedEntry.tyaw -= strafeInput * 1.45 * dt;
          seatedEntry.data.yaw = seatedEntry.tyaw;
        }
        const moveDist = seatedEntry.data.speed * dt;
        const nx = seatedEntry.tx - Math.sin(seatedEntry.tyaw) * moveDist;
        const nz = seatedEntry.tz - Math.cos(seatedEntry.tyaw) * moveDist;
        const gh = getTerrainHeight(nx, nz, this.seed);
        if (gh < WATER_LEVEL + 0.35) {
          seatedEntry.tx = nx;
          seatedEntry.tz = nz;
          seatedEntry.data.x = nx;
          seatedEntry.data.z = nz;
        } else {
          seatedEntry.data.speed = 0;
        }
        const nowDrive = performance.now();
        if (nowDrive - this.lastBoatDriveEmit > 85) {
          this.lastBoatDriveEmit = nowDrive;
          this.callbacks.onEmitBoatDrive(
            seatedEntry.data.id,
            seatedEntry.tx,
            seatedEntry.tz,
            seatedEntry.tyaw,
            seatedEntry.data.speed,
          );
        }
      }

      const seatZ = this.seatedRole === 'driver' ? -0.58 : 0.65;
      const cosB = Math.cos(seatedEntry.group.rotation.y);
      const sinB = Math.sin(seatedEntry.group.rotation.y);
      this.pos.x = seatedEntry.group.position.x + sinB * seatZ;
      this.pos.z = seatedEntry.group.position.z + cosB * seatZ;
      this.pos.y = seatedEntry.group.position.y + 0.25;
      this.velY = 0;
      this.onGround = true;
      this.camera.position.set(this.pos.x, this.pos.y + 1.15, this.pos.z);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      this.updateChunks(false);
      this.callbacks.onPositionUpdate(this.pos.x, this.pos.y, this.pos.z, this.yaw, false);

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
          actionState: 'idle',
        });
      }
      return;
    }

    const wantsMove = Math.abs(forwardInput) > 0.05 || Math.abs(strafeInput) > 0.05;
    const wantsSprint =
      (Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) ||
        this.touchSprint ||
        this.isSprinting) &&
      wantsMove;
    const sprinting = wantsSprint && (this.godMode || this.flyMode || this.callbacks.onStaminaUse(dt * 15));

    const groundH = getTerrainHeight(this.pos.x, this.pos.z, this.seed);
    const inWater = !this.flyMode && groundH < WATER_LEVEL - 0.1;
    const swimming = !this.flyMode && groundH < WATER_LEVEL - 0.65;
    if (!this.wasInWater && swimming) {
      this.sound.playSplash();
    }
    this.wasInWater = swimming;

    const baseSpeed = this.flyMode
      ? sprinting
        ? 22.0
        : 13.5
      : swimming
        ? 3.8
        : inWater
          ? 3.5
          : sprinting
            ? 7.8
            : 4.8;

    if (wantsMove) {
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const moveX = -sinY * forwardInput + cosY * strafeInput;
      const moveZ = -cosY * forwardInput - sinY * strafeInput;
      const len = Math.hypot(moveX, moveZ) || 1;
      const nx = this.pos.x + (moveX / len) * baseSpeed * dt;
      const nz = this.pos.z + (moveZ / len) * baseSpeed * dt;

      let blocked = false;
      if (!this.flyMode) {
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
      }

      if (!blocked) {
        this.pos.x = nx;
        this.pos.z = nz;
      }
      this.bobPhase += dt * (swimming ? 6.5 : sprinting ? 12 : 8);
    }

    const newGround = Math.max(WATER_LEVEL - 0.65, getTerrainHeight(this.pos.x, this.pos.z, this.seed));
    if (this.flyMode) {
      const ascend = (this.keys['Space'] ? 1 : 0) - (this.keys['KeyC'] ? 1 : 0);
      if (ascend !== 0) {
        this.pos.y += ascend * 10.5 * dt;
      }
      this.pos.y = Math.max(newGround, this.pos.y);
      this.velY = 0;
      this.onGround = false;
      this.maxFallY = this.pos.y;
    } else if (!this.onGround) {
      this.velY -= 17.5 * dt;
      this.pos.y += this.velY * dt;
      if (this.pos.y > this.maxFallY) this.maxFallY = this.pos.y;
      if (this.pos.y <= newGround) {
        const dropHeight = this.maxFallY - newGround;
        if (dropHeight > 5.4 && !inWater && !this.godMode) {
          this.callbacks.onFallDamage(Math.round((dropHeight - 4.8) * 8));
        }
        this.pos.y = newGround;
        this.velY = 0;
        this.onGround = true;
        this.maxFallY = newGround;
      }
    } else {
      this.pos.y = THREE.MathUtils.damp(this.pos.y, newGround, 14, dt);
      this.maxFallY = newGround;
    }

    const swimBob = swimming ? Math.sin(this.clock.elapsedTime * 2.8) * 0.05 : 0;
    const eyeBob = wantsMove && this.onGround ? Math.sin(this.bobPhase) * 0.045 : 0;
    this.camera.position.set(this.pos.x, this.pos.y + 1.68 + eyeBob + swimBob, this.pos.z);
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

    if (this.buildGhostGroup && (this.buildPreviewKind || this.boatPreviewActive)) {
      const dist = this.boatPreviewActive ? 4.2 : 3.2;
      const gx = this.pos.x - Math.sin(this.yaw) * dist;
      const gz = this.pos.z - Math.cos(this.yaw) * dist;
      const gy = getTerrainHeight(gx, gz, this.seed);
      this.buildGhostGroup.position.set(gx, this.boatPreviewActive ? Math.max(WATER_LEVEL, gy) : gy, gz);
      this.buildGhostGroup.rotation.y = this.yaw;
      this.buildGhostValid = this.boatPreviewActive ? gy <= WATER_LEVEL + 0.85 : gy > WATER_LEVEL + 0.1;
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
    for (const entry of this.boatMeshes.values()) {
      entry.group.position.x = THREE.MathUtils.damp(entry.group.position.x, entry.tx, 10, dt);
      entry.group.position.z = THREE.MathUtils.damp(entry.group.position.z, entry.tz, 10, dt);
      entry.group.position.y = WATER_LEVEL + 0.04 + Math.sin(elapsed * 2.2 + entry.tx * 0.4) * 0.035;
      entry.group.rotation.y = entry.tyaw;
      entry.group.rotation.z = Math.sin(elapsed * 1.9 + entry.tz * 0.3) * 0.028;

      const paddle = entry.group.getObjectByName('paddle');
      if (paddle) {
        const speedAbs = Math.abs(entry.data.speed);
        paddle.rotation.x = speedAbs > 0.6 ? Math.sin(elapsed * 8) * 0.45 : 0;
      }
    }

    for (const [pid, entry] of this.remotePlayers) {
      let seatedBoat: { group: THREE.Group; seatZ: number } | null = null;
      for (const b of this.boatMeshes.values()) {
        if (b.data.driverId === pid) {
          seatedBoat = { group: b.group, seatZ: -0.58 };
          break;
        }
        if (b.data.passengerId === pid) {
          seatedBoat = { group: b.group, seatZ: 0.65 };
          break;
        }
      }

      if (seatedBoat) {
        const cosB = Math.cos(seatedBoat.group.rotation.y);
        const sinB = Math.sin(seatedBoat.group.rotation.y);
        entry.group.position.x = seatedBoat.group.position.x + sinB * seatedBoat.seatZ;
        entry.group.position.z = seatedBoat.group.position.z + cosB * seatedBoat.seatZ;
        entry.group.position.y = seatedBoat.group.position.y + 0.16;
        entry.group.rotation.y = seatedBoat.group.rotation.y + Math.PI;
      } else {
        entry.group.position.x = THREE.MathUtils.damp(entry.group.position.x, entry.tx, 10, dt);
        entry.group.position.y = THREE.MathUtils.damp(entry.group.position.y, entry.ty, 10, dt);
        entry.group.position.z = THREE.MathUtils.damp(entry.group.position.z, entry.tz, 10, dt);
        entry.group.rotation.y = entry.tyaw + Math.PI;
      }

      const moving =
        !seatedBoat &&
        !entry.data.isSleeping &&
        (entry.data.actionState === 'walk' || entry.data.actionState === 'sprint');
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
          !entry.data.isSleeping && entry.data.actionState === 'swing'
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
      if (this.renderer.shadowMap.enabled) {
        this.shadowFrameToggle = !this.shadowFrameToggle;
        if (this.shadowFrameToggle) {
          this.renderer.shadowMap.needsUpdate = true;
        }
      }
      this.renderer.render(this.scene, this.camera);

      if (this.showFps) {
        this.fpsFrames++;
        this.fpsAccum += dt;
        if (this.fpsAccum >= 0.5) {
          const fps = Math.round(this.fpsFrames / this.fpsAccum);
          this.fpsFrames = 0;
          this.fpsAccum = 0;
          this.callbacks.onFpsUpdate?.(fps);
        }
      }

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
    window.removeEventListener('pointerdown', this.onAudioGesture);
    window.removeEventListener('touchstart', this.onAudioGesture);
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
    (this.starPoints.material as THREE.Material).dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.sunOrb.geometry.dispose();
    (this.sunOrb.material as THREE.Material).dispose();
    this.sunHalo.geometry.dispose();
    (this.sunHalo.material as THREE.Material).dispose();
    this.moonOrb.geometry.dispose();
    (this.moonOrb.material as THREE.Material).dispose();
    this.cloudMat.dispose();
    this.cloudGeos.forEach((g) => g.dispose());
    this.cloudGeos = [];
    this.geos.dispose();
    this.mats.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
