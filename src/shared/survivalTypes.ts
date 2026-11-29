export const CHUNK_SIZE = 32;
export const WATER_LEVEL = 0.0;

export type BiomeType = 'rainforest' | 'bamboo_basin' | 'highland' | 'riverbank';

export type NodeKind =
  | 'tree'
  | 'palm'
  | 'banana'
  | 'rock'
  | 'bush'
  | 'stick_pile'
  | 'stone_pile'
  | 'bamboo'
  | 'ruin_crate';

export type ItemId =
  | 'stick'
  | 'long_stick'
  | 'stone'
  | 'palm_leaf'
  | 'fiber'
  | 'herb_leaf'
  | 'resin'
  | 'coconut'
  | 'banana'
  | 'raw_meat'
  | 'cooked_meat'
  | 'charcoal'
  | 'stone_blade'
  | 'stone_axe'
  | 'wooden_spear'
  | 'torch'
  | 'leaf_bandage'
  | 'coconut_bidon'
  | 'herbal_brew'
  | 'wooden_boat';

export type StructureKind = 'campfire' | 'shelter' | 'water_collector';
export type WeatherType = 'clear' | 'overcast' | 'rain';
export interface WeatherHistoryEntry {
  weather: WeatherType;
  worldTime: number;
  timestamp: number;
}
export type WildlifeKind = 'boar' | 'jaguar' | 'caiman';

export interface ItemDef {
  id: ItemId;
  name: string;
  category: 'resource' | 'tool' | 'food' | 'medicine';
  description: string;
  equippable?: boolean;
  consumable?: boolean;
  hungerProtein?: number;
  hungerCarbs?: number;
  hydration?: number;
  energy?: number;
  hp?: number;
  poisonRisk?: number;
  curesPoison?: boolean;
  curesLaceration?: boolean;
  maxStack: number;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  stick: {
    id: 'stick',
    name: 'Stick',
    category: 'resource',
    description: 'Dry jungle branch used for tools and campfires.',
    maxStack: 25,
  },
  long_stick: {
    id: 'long_stick',
    name: 'Long Stick',
    category: 'resource',
    description: 'Sturdy pole for spears, shelters, and water collectors.',
    maxStack: 16,
  },
  stone: {
    id: 'stone',
    name: 'River Stone',
    category: 'resource',
    description: 'Hard stone for blades, axes, and fire rings.',
    maxStack: 25,
  },
  palm_leaf: {
    id: 'palm_leaf',
    name: 'Palm Frond',
    category: 'resource',
    description: 'Broad waterproof frond for shelter roofs and funnels.',
    maxStack: 20,
  },
  fiber: {
    id: 'fiber',
    name: 'Plant Fiber',
    category: 'resource',
    description: 'Tough vine fiber used as cordage for crafting.',
    maxStack: 30,
  },
  herb_leaf: {
    id: 'herb_leaf',
    name: 'Molineria Leaf',
    category: 'medicine',
    description: 'Medicinal rainforest leaf for bandages and brews.',
    maxStack: 20,
  },
  resin: {
    id: 'resin',
    name: 'Tree Resin',
    category: 'resource',
    description: 'Flammable sap that keeps torches and fires burning.',
    maxStack: 20,
  },
  coconut: {
    id: 'coconut',
    name: 'Green Coconut',
    category: 'food',
    description: 'Hydrating coconut water and crisp flesh.',
    equippable: true,
    consumable: true,
    hydration: 28,
    hungerCarbs: 12,
    energy: 8,
    maxStack: 10,
  },
  banana: {
    id: 'banana',
    name: 'Wild Banana',
    category: 'food',
    description: 'Sweet energy-rich jungle fruit.',
    equippable: true,
    consumable: true,
    hungerCarbs: 26,
    hydration: 8,
    energy: 10,
    maxStack: 14,
  },
  raw_meat: {
    id: 'raw_meat',
    name: 'Raw Meat',
    category: 'food',
    description: 'Uncooked game meat. Cook on a campfire before eating.',
    consumable: true,
    hungerProtein: 16,
    poisonRisk: 0.75,
    maxStack: 10,
  },
  cooked_meat: {
    id: 'cooked_meat',
    name: 'Cooked Meat',
    category: 'food',
    description: 'Roasted protein-rich meat. Safe and restorative.',
    equippable: true,
    consumable: true,
    hungerProtein: 42,
    energy: 16,
    hp: 12,
    maxStack: 10,
  },
  charcoal: {
    id: 'charcoal',
    name: 'Charcoal',
    category: 'medicine',
    description: 'Collected from fires. Neutralizes food poisoning.',
    equippable: true,
    consumable: true,
    curesPoison: true,
    hydration: -4,
    maxStack: 14,
  },
  stone_blade: {
    id: 'stone_blade',
    name: 'Stone Blade',
    category: 'tool',
    description: 'Sharp chipped flint blade for crafting and skinning.',
    equippable: true,
    maxStack: 4,
  },
  stone_axe: {
    id: 'stone_axe',
    name: 'Stone Axe',
    category: 'tool',
    description: 'Chops trees and breaks stone outcrops rapidly.',
    equippable: true,
    maxStack: 2,
  },
  wooden_spear: {
    id: 'wooden_spear',
    name: 'Wooden Spear',
    category: 'tool',
    description: 'Long-reach hunting and defense weapon against predators.',
    equippable: true,
    maxStack: 2,
  },
  torch: {
    id: 'torch',
    name: 'Resin Torch',
    category: 'tool',
    description: 'Casts warm firelight through dark jungle nights.',
    equippable: true,
    maxStack: 3,
  },
  leaf_bandage: {
    id: 'leaf_bandage',
    name: 'Leaf Bandage',
    category: 'medicine',
    description: 'Stops bleeding lacerations and restores health.',
    equippable: true,
    consumable: true,
    curesLaceration: true,
    hp: 26,
    maxStack: 12,
  },
  coconut_bidon: {
    id: 'coconut_bidon',
    name: 'Clean Bidon',
    category: 'food',
    description: 'Sealed coconut flask filled with pure boiled water.',
    equippable: true,
    consumable: true,
    hydration: 48,
    energy: 10,
    maxStack: 6,
  },
  herbal_brew: {
    id: 'herbal_brew',
    name: 'Herbal Infusion',
    category: 'medicine',
    description: 'Soothing jungle tea that cures poisoning and restores hydration.',
    equippable: true,
    consumable: true,
    hydration: 35,
    hp: 20,
    energy: 14,
    curesPoison: true,
    maxStack: 8,
  },
  wooden_boat: {
    id: 'wooden_boat',
    name: 'Outrigger Canoe',
    category: 'tool',
    description: '2-player tropical outrigger canoe. Deploy on river or sea to sail together.',
    equippable: true,
    maxStack: 2,
  },
};

export interface CraftRecipe {
  id: string;
  output: ItemId;
  outputCount: number;
  ingredients: Array<{ itemId: ItemId; count: number }>;
  note: string;
}

export const CRAFT_RECIPES: CraftRecipe[] = [
  {
    id: 'recipe_stone_blade',
    output: 'stone_blade',
    outputCount: 1,
    ingredients: [{ itemId: 'stone', count: 2 }],
    note: 'Knap two river stones together.',
  },
  {
    id: 'recipe_stone_axe',
    output: 'stone_axe',
    outputCount: 1,
    ingredients: [
      { itemId: 'stick', count: 1 },
      { itemId: 'stone', count: 1 },
      { itemId: 'fiber', count: 2 },
    ],
    note: 'Essential forestry & mining tool.',
  },
  {
    id: 'recipe_wooden_spear',
    output: 'wooden_spear',
    outputCount: 1,
    ingredients: [
      { itemId: 'long_stick', count: 1 },
      { itemId: 'stone_blade', count: 1 },
      { itemId: 'fiber', count: 2 },
    ],
    note: 'High damage against boars, caimans, and jaguars.',
  },
  {
    id: 'recipe_torch',
    output: 'torch',
    outputCount: 1,
    ingredients: [
      { itemId: 'stick', count: 1 },
      { itemId: 'fiber', count: 1 },
      { itemId: 'resin', count: 1 },
    ],
    note: 'Illuminates the canopy at night and scares predators.',
  },
  {
    id: 'recipe_leaf_bandage',
    output: 'leaf_bandage',
    outputCount: 1,
    ingredients: [
      { itemId: 'herb_leaf', count: 2 },
      { itemId: 'fiber', count: 1 },
    ],
    note: 'Treats lacerations and stops bleeding.',
  },
  {
    id: 'recipe_coconut_bidon',
    output: 'coconut_bidon',
    outputCount: 1,
    ingredients: [
      { itemId: 'coconut', count: 1 },
      { itemId: 'fiber', count: 2 },
    ],
    note: 'Portable clean water reserve.',
  },
  {
    id: 'recipe_herbal_brew',
    output: 'herbal_brew',
    outputCount: 1,
    ingredients: [
      { itemId: 'herb_leaf', count: 2 },
      { itemId: 'coconut', count: 1 },
    ],
    note: 'Cures parasites and food poisoning.',
  },
  {
    id: 'recipe_wooden_boat',
    output: 'wooden_boat',
    outputCount: 1,
    ingredients: [
      { itemId: 'long_stick', count: 4 },
      { itemId: 'palm_leaf', count: 3 },
      { itemId: 'fiber', count: 4 },
      { itemId: 'resin', count: 2 },
    ],
    note: '2-seater outrigger canoe for rivers & open sea.',
  },
];

export interface StructureBlueprint {
  kind: StructureKind;
  name: string;
  description: string;
  ingredients: Array<{ itemId: ItemId; count: number }>;
}

export const BUILD_BLUEPRINTS: StructureBlueprint[] = [
  {
    kind: 'campfire',
    name: 'Stone Campfire',
    description: 'Cooks raw meat, boils clean water, and casts warm light at night.',
    ingredients: [
      { itemId: 'stick', count: 4 },
      { itemId: 'stone', count: 3 },
    ],
  },
  {
    kind: 'shelter',
    name: 'Leaf Shelter',
    description: 'Rest to recover energy & health. Shields nearby campfires from rain.',
    ingredients: [
      { itemId: 'stick', count: 5 },
      { itemId: 'palm_leaf', count: 4 },
      { itemId: 'fiber', count: 2 },
    ],
  },
  {
    kind: 'water_collector',
    name: 'Bamboo Water Collector',
    description: 'Captures clean drinking water automatically from rain and morning dew.',
    ingredients: [
      { itemId: 'long_stick', count: 3 },
      { itemId: 'palm_leaf', count: 3 },
      { itemId: 'fiber', count: 2 },
    ],
  },
];

export interface WorldNode {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  maxHp: number;
}

export interface WorldStructure {
  id: string;
  kind: StructureKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  ownerName: string;
  fuel: number;
  cookingMeat: number;
  hasRawMeat: boolean;
  hasCookedMeat: boolean;
  waterLevel: number;
  charcoalCount: number;
}

export interface DroppedItem {
  id: string;
  itemId: ItemId;
  count: number;
  x: number;
  y: number;
  z: number;
}

export interface WildlifeEntity {
  id: string;
  kind: WildlifeKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: 'wander' | 'flee' | 'chase' | 'dead';
}

export interface WorldBoat {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  ownerName: string;
  driverId: string | null;
  passengerId: string | null;
}

export interface RemotePlayerState {
  id: string;
  userId: string;
  name: string;
  isAdmin: boolean;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  heldItem: ItemId | null;
  actionState: 'idle' | 'walk' | 'sprint' | 'swing';
  hp: number;
  isDead: boolean;
  isSleeping?: boolean;
  godMode?: boolean;
  allyIds: string[];
}

export interface SavedSurvivorState {
  roomId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  color: string;
  isDead: boolean;
  godMode: boolean;
  vitals: PlayerVitals;
  inventory: Partial<Record<ItemId, number>>;
  hotbarItems: Array<ItemId | null>;
  updatedAt: number;
}

export type GraphicsQuality = 'performance' | 'balanced' | 'ultra';

export interface GameSettings {
  quality: GraphicsQuality;
  shadows: boolean;
  lookSensitivity: number;
  showFps?: boolean;
}

export interface AdminUserSummary {
  userId: string;
  username: string;
  isAdmin: boolean;
  online: boolean;
  isSleeping?: boolean;
  godMode?: boolean;
  roomId?: string;
  hp?: number;
  x?: number;
  z?: number;
}

export interface AdminGiftPayload {
  itemId: ItemId;
  count: number;
  keepOnDeath: boolean;
  fromAdmin: string;
  timestamp: number;
}

export interface AllyInvite {
  fromId: string;
  fromName: string;
  fromColor: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  timestamp: number;
}

export interface PlayerVitals {
  hp: number;
  hydration: number;
  protein: number;
  carbs: number;
  energy: number;
  stamina: number;
  muddy: boolean;
  laceration: number;
  poisoning: number;
}

// ============================================================
// INFINITE MAINLAND CONTINENT, RIVERS & COASTLINE TERRAIN MATH
// ============================================================

export function hash2D(ix: number, iz: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const u = fade(fx);
  const v = fade(fz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}

export function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let total = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise2D(x * frequency, z * frequency, seed + i * 1013) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.02;
  }
  return total / norm;
}

function getContinentMask(x: number, z: number, seed: number): number {
  // Vast warped continental shelf so worlds form expansive mainlands with bays, peninsulas, and distant straits
  const wx = x + fbm2D(x * 0.0032, z * 0.0032, seed + 61, 3) * 75;
  const wz = z + fbm2D(x * 0.0032 + 37, z * 0.0032 - 23, seed + 97, 3) * 75;

  const macro = fbm2D(wx * 0.00185, wz * 0.00185, seed + 17, 4);
  const coastalDetail = fbm2D(x * 0.008, z * 0.008, seed + 223, 2) * 0.09;

  // Ensure the central landing zone around (0, 0) connects smoothly into a huge mainland heartland
  const originDist = Math.hypot(x - 16, z + 12);
  const originShelf = Math.max(0, 1 - originDist / 220) * 0.34;

  const raw = macro + coastalDetail + originShelf + 0.27;
  const t = Math.max(0, Math.min(1, raw / 0.42));
  return fade(t);
}

export function getRiverFactor(x: number, z: number, seed: number): number {
  const warpX = fbm2D(x * 0.0032, z * 0.0032, seed + 77, 3) * 62;
  const warpZ = fbm2D(x * 0.0032 + 19.3, z * 0.0032 - 8.1, seed + 131, 3) * 62;
  return Math.abs(fbm2D((x + 34 + warpX) * 0.0052, (z + 22 + warpZ) * 0.0052, seed + 307, 3));
}

export function getBiomeAt(x: number, z: number, seed: number): BiomeType {
  const h = getTerrainHeight(x, z, seed);
  if (h < WATER_LEVEL + 0.95) return 'riverbank';

  const moisture = fbm2D(x * 0.0045 + 50, z * 0.0045 - 30, seed + 555, 3);
  if (h > 8.2) return 'highland';
  if (moisture > 0.12) return 'bamboo_basin';
  return 'rainforest';
}

export function getTerrainHeight(x: number, z: number, seed: number): number {
  const continentMask = getContinentMask(x, z, seed);
  const detail = fbm2D(x * 0.04, z * 0.04, seed + 91, 2) * 0.95;
  const hills = fbm2D(x * 0.011, z * 0.011, seed, 4) * 6.8;
  const peak = Math.max(0, fbm2D(x * 0.0065 - 14, z * 0.0065 + 22, seed + 409, 3)) * 13.5;

  // Sea floor is -2.4m; continuous mainland rises from coastal beaches -> dense rainforest valleys -> highland ridges
  const seaFloor = -2.4 + detail * 0.35;
  const landHeight = 1.65 + Math.max(0, hills + 3.0) + peak * continentMask + detail;
  let h = lerp(seaFloor, landHeight, Math.pow(continentMask, 0.68));

  // Carve wide navigable rivers meandering across the mainland out to the coast
  if (continentMask > 0.22) {
    const river = getRiverFactor(x, z, seed);
    if (river < 0.095) {
      const bankT = fade(river / 0.095);
      h = lerp(-1.45 + detail * 0.22, h, bankT);
    }
  }

  // Gentle flat beach-side clearing at spawn (0, 0)
  const distFromOrigin = Math.hypot(x, z);
  if (distFromOrigin < 20) {
    const t = Math.max(0, Math.min(1, (distFromOrigin - 8) / 12));
    h = lerp(2.2 + detail * 0.2, h, fade(t));
  }

  return h;
}

export function createSeededRng(seedNum: number): () => number {
  let s = seedNum | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getNodeMaxHp(kind: NodeKind): number {
  switch (kind) {
    case 'tree':
      return 10;
    case 'palm':
      return 7;
    case 'rock':
      return 6;
    case 'bamboo':
      return 5;
    case 'banana':
    case 'ruin_crate':
      return 2;
    case 'bush':
    case 'stick_pile':
    case 'stone_pile':
      return 1;
  }
}

export function canToolHarvestNode(kind: NodeKind, tool: ItemId | null): boolean {
  if (kind === 'tree' || kind === 'palm') {
    return tool === 'stone_axe' || tool === 'stone_blade' || tool === 'wooden_spear';
  }
  if (kind === 'rock') {
    return tool === 'stone_axe' || tool === 'stone_blade';
  }
  if (kind === 'bamboo') {
    return tool === 'stone_axe' || tool === 'stone_blade' || tool === 'wooden_spear';
  }
  return true;
}

export function getHarvestDamage(kind: NodeKind, tool: ItemId | null): number {
  if (!canToolHarvestNode(kind, tool)) return 0;
  if (kind === 'tree' || kind === 'palm' || kind === 'rock' || kind === 'bamboo') {
    if (tool === 'stone_axe') return 2.5;
    if (tool === 'stone_blade') return 1.5;
    if (tool === 'wooden_spear') return 1.2;
    return 0;
  }
  return 1;
}

export function getRandomIslandSpawn(seed: number): { x: number; y: number; z: number } {
  for (let attempt = 0; attempt < 90; attempt++) {
    const x = (Math.random() - 0.5) * 620;
    const z = (Math.random() - 0.5) * 620;
    const y = getTerrainHeight(x, z, seed);
    if (y > WATER_LEVEL + 0.85 && y < 10.5) {
      return { x, y, z };
    }
  }
  const fallbackY = getTerrainHeight(0, 0, seed);
  return { x: 0, y: fallbackY, z: 0 };
}

export function generateChunkNodes(cx: number, cz: number, seed: number): WorldNode[] {
  const chunkSeed = (cx * 73856093) ^ (cz * 19349663) ^ (seed * 83492791);
  const rng = createSeededRng(chunkSeed);
  const nodes: WorldNode[] = [];

  const minX = cx * CHUNK_SIZE;
  const minZ = cz * CHUNK_SIZE;
  const attempts = 36;

  for (let i = 0; i < attempts; i++) {
    const x = minX + 1.5 + rng() * (CHUNK_SIZE - 3);
    const z = minZ + 1.5 + rng() * (CHUNK_SIZE - 3);

    if (Math.hypot(x, z) < 5.5) continue;

    const y = getTerrainHeight(x, z, seed);
    if (y < WATER_LEVEL + 0.16) continue;

    const biome = getBiomeAt(x, z, seed);
    const roll = rng();

    let kind: NodeKind = 'tree';
    let scale = 0.85 + rng() * 0.48;

    if (i === 0 && rng() < 0.22 && Math.hypot(x, z) > 15) {
      kind = 'ruin_crate';
      scale = 1.0;
    } else if (biome === 'riverbank') {
      if (roll < 0.32) {
        kind = 'palm';
      } else if (roll < 0.5) {
        kind = 'stone_pile';
      } else if (roll < 0.65) {
        kind = 'rock';
      } else if (roll < 0.82) {
        kind = 'stick_pile';
      } else if (roll < 0.92) {
        kind = 'bush';
      } else {
        kind = 'banana';
      }
    } else if (biome === 'bamboo_basin') {
      if (roll < 0.34) {
        kind = 'bamboo';
      } else if (roll < 0.52) {
        kind = 'banana';
      } else if (roll < 0.7) {
        kind = 'bush';
      } else if (roll < 0.82) {
        kind = 'stick_pile';
      } else if (roll < 0.9) {
        kind = 'stone_pile';
      } else {
        kind = 'tree';
      }
    } else if (biome === 'highland') {
      if (roll < 0.3) {
        kind = 'rock';
      } else if (roll < 0.45) {
        kind = 'stone_pile';
      } else if (roll < 0.7) {
        kind = 'tree';
      } else if (roll < 0.86) {
        kind = 'stick_pile';
      } else {
        kind = 'bush';
      }
    } else {
      if (roll < 0.35) {
        kind = 'tree';
      } else if (roll < 0.49) {
        kind = 'palm';
      } else if (roll < 0.61) {
        kind = 'banana';
      } else if (roll < 0.76) {
        kind = 'bush';
      } else if (roll < 0.86) {
        kind = 'stick_pile';
      } else if (roll < 0.94) {
        kind = 'stone_pile';
      } else {
        kind = 'rock';
      }
    }

    let tooClose = false;
    const minDist = kind === 'tree' || kind === 'palm' ? 3.1 : 1.85;
    for (const existing of nodes) {
      if (Math.hypot(existing.x - x, existing.z - z) < minDist) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    nodes.push({
      id: `${cx}_${cz}_${i}`,
      kind,
      x,
      y,
      z,
      scale,
      rotY: rng() * Math.PI * 2,
      maxHp: getNodeMaxHp(kind),
    });
  }

  return nodes;
}

export function hashRoomSeed(roomId: string): number {
  let h = 482719;
  for (let i = 0; i < roomId.length; i++) {
    h = ((h << 5) - h + roomId.charCodeAt(i)) | 0;
  }
  return (Math.abs(h) % 900000) + 100000;
}

export type ClientMessage =
  | { type: 'join'; token: string; roomId: string; color: string }
  | {
      type: 'player:move';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      heldItem: ItemId | null;
      actionState: 'idle' | 'walk' | 'sprint' | 'swing';
      hp: number;
      isDead: boolean;
    }
  | { type: 'player:respawn' }
  | {
      type: 'player:sync_state';
      vitals: PlayerVitals;
      inventory: Partial<Record<ItemId, number>>;
      hotbarItems: Array<ItemId | null>;
    }
  | {
      type: 'player:logout';
      vitals: PlayerVitals;
      inventory: Partial<Record<ItemId, number>>;
      hotbarItems: Array<ItemId | null>;
    }
  | { type: 'player:consume_or_drop_protected'; itemId: ItemId; count: number }
  | { type: 'player:hit'; targetPlayerId: string; damage: number }
  | { type: 'ally:invite'; targetPlayerId: string }
  | { type: 'ally:respond'; fromPlayerId: string; accept: boolean }
  | { type: 'ally:leave'; targetPlayerId: string }
  | { type: 'node:hit'; nodeId: string; damage: number }
  | { type: 'structure:place'; kind: StructureKind; x: number; y: number; z: number; rotY: number }
  | {
      type: 'structure:interact';
      structureId: string;
      action: 'add_fuel' | 'place_meat' | 'take_meat' | 'take_charcoal' | 'take_water';
    }
  | { type: 'item:drop'; itemId: ItemId; count: number; x: number; y: number; z: number }
  | { type: 'item:pickup'; dropId: string }
  | { type: 'wildlife:hit'; entityId: string; damage: number; px: number; pz: number }
  | { type: 'boat:place'; x: number; z: number; yaw: number }
  | { type: 'boat:board'; boatId: string }
  | { type: 'boat:drive'; boatId: string; x: number; z: number; yaw: number; speed: number }
  | { type: 'boat:exit'; boatId: string }
  | { type: 'chat:send'; text: string }
  | { type: 'admin:list_users' }
  | { type: 'admin:set_role'; targetUserId: string; isAdmin: boolean }
  | {
      type: 'admin:give_item';
      targetUserId: string;
      itemId: ItemId;
      count: number;
      keepOnDeath: boolean;
    }
  | { type: 'admin:set_time'; hour: number }
  | { type: 'admin:freeze_time'; locked: boolean }
  | { type: 'admin:set_weather'; weather: WeatherType }
  | { type: 'admin:broadcast'; text: string }
  | { type: 'admin:heal_user'; targetUserId: string }
  | { type: 'admin:heal_all' }
  | { type: 'admin:toggle_godmode'; targetUserId: string; enabled: boolean }
  | { type: 'admin:kill_user'; targetUserId: string }
  | { type: 'admin:teleport'; mode: 'to_user' | 'summon_user'; targetUserId: string }
  | { type: 'admin:teleport_coords'; x: number; z: number }
  | { type: 'admin:spawn_boat'; x: number; z: number; yaw: number }
  | { type: 'admin:clear_boats' }
  | { type: 'admin:spawn_wildlife'; kind: WildlifeKind; x: number; z: number }
  | { type: 'admin:clear_wildlife' }
  | { type: 'admin:kick_user'; targetUserId: string };

export type ServerMessage =
  | {
      type: 'world:init';
      playerId: string;
      userId: string;
      username: string;
      isAdmin: boolean;
      roomId: string;
      seed: number;
      spawnX: number;
      spawnY: number;
      spawnZ: number;
      spawnYaw?: number;
      worldTime: number;
      timeFrozen?: boolean;
      weather: WeatherType;
      depletedNodes: string[];
      structures: WorldStructure[];
      droppedItems: DroppedItem[];
      wildlife: WildlifeEntity[];
      boats: WorldBoat[];
      players: RemotePlayerState[];
      chatHistory: ChatMessage[];
      protectedCounts: Partial<Record<ItemId, number>>;
      pendingGifts: AdminGiftPayload[];
      savedVitals?: PlayerVitals;
      savedInventory?: Partial<Record<ItemId, number>>;
      savedHotbar?: Array<ItemId | null>;
      savedGodMode?: boolean;
      restoredFromSleeper?: boolean;
    }
  | { type: 'auth:error'; message: string }
  | {
      type: 'world:tick';
      worldTime: number;
      timeFrozen?: boolean;
      weather: WeatherType;
      players: RemotePlayerState[];
      wildlife: WildlifeEntity[];
      boats: WorldBoat[];
    }
  | {
      type: 'player:respawned';
      x: number;
      y: number;
      z: number;
      protectedCounts: Partial<Record<ItemId, number>>;
    }
  | { type: 'player:teleported'; x: number; y: number; z: number; reason: string }
  | { type: 'player:healed'; byAdmin: string }
  | { type: 'player:godmode'; enabled: boolean; byAdmin: string }
  | { type: 'player:logged_out'; message: string }
  | { type: 'player:kicked'; reason: string }
  | { type: 'node:depleted'; nodeId: string }
  | { type: 'node:respawned'; nodeId: string }
  | { type: 'structure:added'; structure: WorldStructure }
  | { type: 'structure:updated'; structure: WorldStructure }
  | { type: 'boat:added'; boat: WorldBoat }
  | { type: 'boat:updated'; boat: WorldBoat }
  | { type: 'boat:removed'; boatId: string }
  | { type: 'drop:added'; drop: DroppedItem }
  | { type: 'drop:removed'; dropId: string }
  | { type: 'player:left'; playerId: string }
  | { type: 'player:attacked'; targetPlayerId: string; damage: number; cause: string }
  | { type: 'ally:invited'; fromId: string; fromName: string; fromColor: string }
  | { type: 'ally:notice'; text: string }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'admin:users'; users: AdminUserSummary[] }
  | {
      type: 'admin:gift_received';
      itemId: ItemId;
      count: number;
      keepOnDeath: boolean;
      fromAdmin: string;
    }
  | { type: 'admin:role_updated'; isAdmin: boolean; message: string }
  | { type: 'admin:notice'; text: string };
