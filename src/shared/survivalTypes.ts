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
  | 'herbal_brew';

export type StructureKind = 'campfire' | 'shelter' | 'water_collector';
export type WeatherType = 'clear' | 'overcast' | 'rain';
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
    name: 'Clean Water Bidon',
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
    consumable: true,
    hydration: 35,
    hp: 20,
    energy: 14,
    curesPoison: true,
    maxStack: 8,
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

export interface RemotePlayerState {
  id: string;
  name: string;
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
  allyIds: string[];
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
// DETERMINISTIC INFINITE ISLAND & ARCHIPELAGO TERRAIN MATH
// ============================================================

export function hash2D(ix: number, iz: number, seed: number): number {
  let h = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  h = h ^ (h >> 16);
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

export function getRiverFactor(x: number, z: number, seed: number): number {
  const warpX = fbm2D(x * 0.0032, z * 0.0032, seed + 77, 3) * 68;
  const warpZ = fbm2D(x * 0.0032 + 19.3, z * 0.0032 - 8.1, seed + 131, 3) * 68;
  const n = Math.abs(fbm2D((x + 36 + warpX) * 0.0052, (z + 24 + warpZ) * 0.0052, seed + 307, 3));
  return n;
}

export function getBiomeAt(x: number, z: number, seed: number): BiomeType {
  const river = getRiverFactor(x, z, seed);
  if (river < 0.095) return 'riverbank';

  const moisture = fbm2D(x * 0.0024 + 50, z * 0.0024 - 30, seed + 555, 3);
  const elevationNoise = fbm2D(x * 0.0036 - 12, z * 0.0036 + 41, seed + 888, 3);

  if (elevationNoise > 0.24) return 'highland';
  if (moisture > 0.14) return 'bamboo_basin';
  return 'rainforest';
}

export function getTerrainHeight(x: number, z: number, seed: number): number {
  // Broad continent-scale hills + deep valleys + majestic jungle plateaus
  const macroContinent = fbm2D(x * 0.0018, z * 0.0018, seed + 211, 3) * 9.5;
  const baseHills = fbm2D(x * 0.0075, z * 0.0075, seed, 4) * 10.5;
  const detail = fbm2D(x * 0.036, z * 0.036, seed + 91, 2) * 1.15;
  const ridge = Math.max(0, fbm2D(x * 0.0042 - 20, z * 0.0042 + 15, seed + 409, 3)) * 18.5;

  let h = 3.8 + macroContinent + baseHills + detail + ridge * 0.55;

  // Flatten gentle coastal-style spawn clearing around (0,0)
  const distFromOrigin = Math.hypot(x, z);
  if (distFromOrigin < 24) {
    const t = Math.max(0, Math.min(1, (distFromOrigin - 10) / 14));
    h = lerp(2.1 + detail * 0.22, h, fade(t));
  }

  // Carve wide winding tropical rivers and lagoons
  const river = getRiverFactor(x, z, seed);
  if (river < 0.088) {
    const bankT = fade(river / 0.088);
    const riverBed = -1.9 + detail * 0.25;
    h = lerp(riverBed, h, bankT);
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

export function generateChunkNodes(cx: number, cz: number, seed: number): WorldNode[] {
  const chunkSeed = (cx * 73856093) ^ (cz * 19349663) ^ (seed * 83492791);
  const rng = createSeededRng(chunkSeed);
  const nodes: WorldNode[] = [];

  const minX = cx * CHUNK_SIZE;
  const minZ = cz * CHUNK_SIZE;
  const attempts = 32;

  for (let i = 0; i < attempts; i++) {
    const x = minX + 1.5 + rng() * (CHUNK_SIZE - 3);
    const z = minZ + 1.5 + rng() * (CHUNK_SIZE - 3);

    if (Math.hypot(x, z) < 6.0) continue;

    const y = getTerrainHeight(x, z, seed);
    if (y < WATER_LEVEL + 0.14) continue;

    const biome = getBiomeAt(x, z, seed);
    const roll = rng();

    let kind: NodeKind = 'tree';
    let maxHp = 4;
    let scale = 0.85 + rng() * 0.48;

    // Rare ancient expedition crates / ruins in jungle
    if (i === 0 && rng() < 0.16 && Math.hypot(x, z) > 16) {
      kind = 'ruin_crate';
      maxHp = 2;
      scale = 1.0;
    } else if (biome === 'riverbank') {
      if (roll < 0.24) {
        kind = 'rock';
        maxHp = 3;
      } else if (roll < 0.52) {
        kind = 'palm';
        maxHp = 3;
      } else if (roll < 0.74) {
        kind = 'bush';
        maxHp = 1;
      } else if (roll < 0.9) {
        kind = 'stick_pile';
        maxHp = 1;
      } else {
        kind = 'banana';
        maxHp = 2;
      }
    } else if (biome === 'bamboo_basin') {
      if (roll < 0.36) {
        kind = 'bamboo';
        maxHp = 2;
      } else if (roll < 0.55) {
        kind = 'banana';
        maxHp = 2;
      } else if (roll < 0.72) {
        kind = 'bush';
        maxHp = 1;
      } else if (roll < 0.86) {
        kind = 'stick_pile';
        maxHp = 1;
      } else {
        kind = 'tree';
        maxHp = 4;
      }
    } else if (biome === 'highland') {
      if (roll < 0.35) {
        kind = 'rock';
        maxHp = 3;
      } else if (roll < 0.6) {
        kind = 'tree';
        maxHp = 4;
      } else if (roll < 0.78) {
        kind = 'stick_pile';
        maxHp = 1;
      } else {
        kind = 'bush';
        maxHp = 1;
      }
    } else {
      if (roll < 0.38) {
        kind = 'tree';
        maxHp = 4;
      } else if (roll < 0.54) {
        kind = 'palm';
        maxHp = 3;
      } else if (roll < 0.66) {
        kind = 'banana';
        maxHp = 2;
      } else if (roll < 0.81) {
        kind = 'bush';
        maxHp = 1;
      } else if (roll < 0.91) {
        kind = 'stick_pile';
        maxHp = 1;
      } else {
        kind = 'rock';
        maxHp = 3;
      }
    }

    let tooClose = false;
    const minDist = kind === 'tree' || kind === 'palm' ? 3.2 : 1.85;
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
      maxHp,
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

// WebSocket Message Contracts
export type ClientMessage =
  | { type: 'join'; roomId: string; name: string; color: string }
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
  | { type: 'chat:send'; text: string };

export type ServerMessage =
  | {
      type: 'world:init';
      playerId: string;
      roomId: string;
      seed: number;
      worldTime: number;
      weather: WeatherType;
      depletedNodes: string[];
      structures: WorldStructure[];
      droppedItems: DroppedItem[];
      wildlife: WildlifeEntity[];
      players: RemotePlayerState[];
      chatHistory: ChatMessage[];
    }
  | {
      type: 'world:tick';
      worldTime: number;
      weather: WeatherType;
      players: RemotePlayerState[];
      wildlife: WildlifeEntity[];
    }
  | { type: 'node:depleted'; nodeId: string }
  | { type: 'node:respawned'; nodeId: string }
  | { type: 'structure:added'; structure: WorldStructure }
  | { type: 'structure:updated'; structure: WorldStructure }
  | { type: 'drop:added'; drop: DroppedItem }
  | { type: 'drop:removed'; dropId: string }
  | { type: 'player:left'; playerId: string }
  | { type: 'player:attacked'; targetPlayerId: string; damage: number; cause: string }
  | { type: 'ally:invited'; fromId: string; fromName: string; fromColor: string }
  | { type: 'ally:notice'; text: string }
  | { type: 'chat:message'; message: ChatMessage };
