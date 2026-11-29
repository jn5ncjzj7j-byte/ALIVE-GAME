import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AdminUserSummary,
  CHUNK_SIZE,
  ChatMessage,
  ClientMessage,
  DroppedItem,
  ITEMS,
  ItemId,
  PlayerVitals,
  RemotePlayerState,
  SavedSurvivorState,
  ServerMessage,
  WATER_LEVEL,
  WeatherType,
  WildlifeEntity,
  WildlifeKind,
  WorldBoat,
  WorldNode,
  WorldStructure,
  canToolHarvestNode,
  generateChunkNodes,
  getHarvestDamage,
  getNodeMaxHp,
  getRandomIslandSpawn,
  getTerrainHeight,
  hashRoomSeed,
} from './src/shared/survivalTypes.ts';
import {
  addProtectedItem,
  authenticateUser,
  clearSavedSurvivorState,
  decrementProtectedItem,
  drainPendingGifts,
  findAccountByTarget,
  findAccountByUserId,
  getAuthStatus,
  listAllAccounts,
  queueOfflineGift,
  saveSurvivorState,
  setAccountAdmin,
  verifySessionToken,
} from './src/server/accountStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

interface ConnectedClient {
  ws: WebSocket;
  player: RemotePlayerState;
  roomId: string;
  lastHitAt: number;
  lastPvpAt: number;
  lastStateSaveAt: number;
  lastVitals?: PlayerVitals;
  lastInventory?: Partial<Record<ItemId, number>>;
  lastHotbar?: Array<ItemId | null>;
}

interface RoomState {
  id: string;
  seed: number;
  worldTime: number;
  timeFrozen: boolean;
  weather: WeatherType;
  weatherTimer: number;
  depletedNodes: Map<string, number>;
  nodeHp: Map<string, number>;
  structures: Map<string, WorldStructure>;
  droppedItems: Map<string, DroppedItem>;
  wildlife: Map<string, WildlifeEntity>;
  boats: Map<string, WorldBoat>;
  clients: Map<string, ConnectedClient>;
  sleepers: Map<string, RemotePlayerState>;
  chatHistory: ChatMessage[];
  lastEmptyAt: number;
}

const rooms = new Map<string, RoomState>();
const activeUserClients = new Map<string, ConnectedClient>();

let idCounter = 1;
function nextId(prefix: string): string {
  idCounter = (idCounter + 1) % 1000000000;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return 'amazonia';
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 24);
  return cleaned || 'amazonia';
}

function sanitizeColor(raw: unknown): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw;
  }
  return '#e09f3e';
}

function getNodeById(nodeId: string, seed: number): WorldNode | null {
  const parts = nodeId.split('_');
  if (parts.length !== 3) return null;
  const cx = Number(parts[0]);
  const cz = Number(parts[1]);
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) return null;
  const nodes = generateChunkNodes(cx, cz, seed);
  return nodes.find((n) => n.id === nodeId) ?? null;
}

function isWildlifeBlocked(x: number, z: number, room: RoomState): boolean {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const nodes = generateChunkNodes(cx + dx, cz + dz, room.seed);
      for (const n of nodes) {
        if (room.depletedNodes.has(n.id)) continue;
        const r =
          n.kind === 'tree'
            ? 0.92
            : n.kind === 'rock'
              ? 1.1
              : n.kind === 'palm'
                ? 0.68
                : n.kind === 'ruin_crate'
                  ? 1.0
                  : 0;
        if (r > 0 && Math.hypot(x - n.x, z - n.z) < r) {
          return true;
        }
      }
    }
  }
  for (const st of room.structures.values()) {
    const sr = st.kind === 'shelter' ? 1.85 : 0.85;
    if (Math.hypot(x - st.x, z - st.z) < sr) {
      return true;
    }
  }
  return false;
}

function hasObstacleBetween(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  room: RoomState,
): boolean {
  const steps = 4;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    if (isWildlifeBlocked(sx, sz, room)) return true;
  }
  return false;
}

const DEFAULT_VITALS: PlayerVitals = {
  hp: 100,
  hydration: 92,
  protein: 88,
  carbs: 88,
  energy: 95,
  stamina: 100,
  muddy: false,
  laceration: 0,
  poisoning: 0,
};

function sanitizeVitals(raw: unknown, fallbackHp = 100): PlayerVitals {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<PlayerVitals>;
  const clamp = (v: unknown, min: number, max: number, def: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
  };
  return {
    hp: clamp(obj.hp, 0, 100, fallbackHp),
    hydration: clamp(obj.hydration, 0, 100, DEFAULT_VITALS.hydration),
    protein: clamp(obj.protein, 0, 100, DEFAULT_VITALS.protein),
    carbs: clamp(obj.carbs, 0, 100, DEFAULT_VITALS.carbs),
    energy: clamp(obj.energy, 0, 100, DEFAULT_VITALS.energy),
    stamina: clamp(obj.stamina, 0, 100, DEFAULT_VITALS.stamina),
    muddy: Boolean(obj.muddy),
    laceration: clamp(obj.laceration, 0, 3, 0),
    poisoning: clamp(obj.poisoning, 0, 3, 0),
  };
}

function sanitizeInventory(raw: unknown): Partial<Record<ItemId, number>> {
  const out: Partial<Record<ItemId, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const def = ITEMS[k as ItemId];
    if (!def) continue;
    const count = Math.floor(Number(v));
    if (Number.isFinite(count) && count > 0) {
      out[k as ItemId] = Math.min(def.maxStack, count);
    }
  }
  return out;
}

function sanitizeHotbar(raw: unknown): Array<ItemId | null> {
  const slots: Array<ItemId | null> = [null, null, null, null, null];
  if (!Array.isArray(raw)) return slots;
  for (let i = 1; i < 5; i++) {
    const item = raw[i];
    if (typeof item === 'string' && ITEMS[item as ItemId]?.equippable) {
      slots[i] = item as ItemId;
    }
  }
  return slots;
}

function getRoomVisiblePlayers(room: RoomState): RemotePlayerState[] {
  return [
    ...Array.from(room.clients.values()).map((c) => c.player),
    ...Array.from(room.sleepers.values()),
  ];
}

function removeSleeperAcrossRooms(userId: string): void {
  for (const r of rooms.values()) {
    const sleeper = r.sleepers.get(userId);
    if (sleeper) {
      r.sleepers.delete(userId);
      broadcastRoom(r, { type: 'player:left', playerId: sleeper.id });
    }
  }
}

function persistClientAsSleeper(client: ConnectedClient, room: RoomState): void {
  const p = client.player;
  const vitals = client.lastVitals ? sanitizeVitals(client.lastVitals, p.hp) : sanitizeVitals({ hp: p.hp }, p.hp);
  vitals.hp = p.hp;
  const inventory = client.lastInventory ?? {};
  const hotbarItems = client.lastHotbar ?? [null, null, null, null, null];

  const saved: SavedSurvivorState = {
    roomId: room.id,
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    pitch: p.pitch,
    color: p.color,
    isDead: p.isDead,
    godMode: Boolean(p.godMode),
    vitals,
    inventory,
    hotbarItems,
    updatedAt: Date.now(),
  };
  saveSurvivorState(p.userId, saved);

  if (!p.isDead) {
    const sleeper: RemotePlayerState = {
      ...p,
      id: `sleeper_${p.userId}`,
      actionState: 'idle',
      isSleeping: true,
      allyIds: [],
    };
    room.sleepers.set(p.userId, sleeper);
  } else {
    room.sleepers.delete(p.userId);
  }
}

function buildAdminUserList(): AdminUserSummary[] {
  return listAllAccounts().map((acc) => {
    const live = activeUserClients.get(acc.userId);
    let sleeper: RemotePlayerState | undefined;
    if (!live) {
      for (const r of rooms.values()) {
        const s = r.sleepers.get(acc.userId);
        if (s) {
          sleeper = s;
          break;
        }
      }
    }
    return {
      userId: acc.userId,
      username: acc.username,
      isAdmin: acc.isAdmin,
      online: Boolean(live),
      isSleeping: Boolean(!live && sleeper),
      godMode: live ? Boolean(live.player.godMode) : Boolean(acc.savedState?.godMode),
      roomId: live?.roomId ?? acc.savedState?.roomId,
      hp: live ? Math.round(live.player.hp) : sleeper ? Math.round(sleeper.hp) : undefined,
      x: live ? Math.round(live.player.x) : sleeper ? Math.round(sleeper.x) : undefined,
      z: live ? Math.round(live.player.z) : sleeper ? Math.round(sleeper.z) : undefined,
    };
  });
}

function broadcastAdminUsers(): void {
  const users = buildAdminUserList();
  for (const client of activeUserClients.values()) {
    const acc = findAccountByUserId(client.player.userId);
    if (acc?.isAdmin) {
      sendToClient(client.ws, { type: 'admin:users', users });
    }
  }
}

function getOrCreateRoom(roomId: string): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      id: roomId,
      seed: hashRoomSeed(roomId),
      worldTime: 9.0,
      timeFrozen: false,
      weather: 'clear',
      weatherTimer: 95,
      depletedNodes: new Map(),
      nodeHp: new Map(),
      structures: new Map(),
      droppedItems: new Map(),
      wildlife: new Map(),
      boats: new Map(),
      clients: new Map(),
      sleepers: new Map(),
      chatHistory: [],
      lastEmptyAt: Date.now(),
    };
    const originY = getTerrainHeight(3.5, 3.5, room.seed);
    if (originY > WATER_LEVEL + 0.3) {
      const starterFire: WorldStructure = {
        id: 'starter_campfire',
        kind: 'campfire',
        x: 3.5,
        y: originY,
        z: 3.5,
        rotY: 0,
        ownerName: 'Expedition',
        fuel: 80,
        cookingMeat: 0,
        hasRawMeat: false,
        hasCookedMeat: false,
        waterLevel: 0,
        charcoalCount: 1,
      };
      room.structures.set(starterFire.id, starterFire);
    }
    rooms.set(roomId, room);
  }
  return room;
}

function removePlayerFromAllBoats(room: RoomState, playerId: string): void {
  for (const boat of room.boats.values()) {
    let changed = false;
    if (boat.driverId === playerId) {
      boat.driverId = null;
      boat.speed = 0;
      changed = true;
    }
    if (boat.passengerId === playerId) {
      boat.passengerId = null;
      changed = true;
    }
    if (changed) {
      broadcastRoom(room, { type: 'boat:updated', boat });
    }
  }
}

function sendToClient(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoom(room: RoomState, msg: ServerMessage, excludePlayerId?: string): void {
  const raw = JSON.stringify(msg);
  for (const [pid, client] of room.clients) {
    if (pid === excludePlayerId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function spawnWildlifeNearPlayers(room: RoomState): void {
  const activeClients = Array.from(room.clients.values()).filter((c) => !c.player.isDead);
  if (activeClients.length === 0) return;

  const targetCap = Math.min(22, activeClients.length * 5 + 3);
  if (room.wildlife.size >= targetCap) return;

  const anchor = activeClients[Math.floor(Math.random() * activeClients.length)].player;
  const angle = Math.random() * Math.PI * 2;
  const dist = 24 + Math.random() * 34;
  const x = anchor.x + Math.cos(angle) * dist;
  const z = anchor.z + Math.sin(angle) * dist;
  const y = getTerrainHeight(x, z, room.seed);

  let kind: WildlifeKind = 'boar';
  let maxHp = 45;

  if (y < WATER_LEVEL + 0.9 && y > WATER_LEVEL - 1.1) {
    kind = 'caiman';
    maxHp = 55;
  } else if (y > WATER_LEVEL + 0.25) {
    const isNight = room.worldTime < 6.0 || room.worldTime > 19.0;
    const isJaguar = Math.random() < (isNight ? 0.45 : 0.22);
    kind = isJaguar ? 'jaguar' : 'boar';
    maxHp = isJaguar ? 65 : 45;
  } else {
    return;
  }

  const entity: WildlifeEntity = {
    id: nextId(kind),
    kind,
    x,
    y: Math.max(WATER_LEVEL - 0.15, y),
    z,
    yaw: Math.random() * Math.PI * 2,
    hp: maxHp,
    maxHp,
    state: 'wander',
  };
  room.wildlife.set(entity.id, entity);
}

// Authoritative 10Hz Server World Loop
setInterval(() => {
  const now = Date.now();
  const dt = 0.1;

  for (const [roomId, room] of rooms) {
    if (room.clients.size === 0) {
      if (roomId !== 'amazonia' && room.sleepers.size === 0 && now - room.lastEmptyAt > 600000) {
        rooms.delete(roomId);
      }
      continue;
    }

    if (!room.timeFrozen) {
      room.worldTime = (room.worldTime + dt * 0.022) % 24;
    }

    room.weatherTimer -= dt;
    if (room.weatherTimer <= 0) {
      if (room.weather === 'clear') {
        room.weather = 'overcast';
        room.weatherTimer = 28 + Math.random() * 25;
      } else if (room.weather === 'overcast') {
        room.weather = Math.random() < 0.72 ? 'rain' : 'clear';
        room.weatherTimer = 35 + Math.random() * 45;
      } else {
        room.weather = 'clear';
        room.weatherTimer = 75 + Math.random() * 75;
      }
    }

    for (const [nodeId, respawnAt] of room.depletedNodes) {
      if (now >= respawnAt) {
        room.depletedNodes.delete(nodeId);
        room.nodeHp.delete(nodeId);
        broadcastRoom(room, { type: 'node:respawned', nodeId });
      }
    }

    const shelters = Array.from(room.structures.values()).filter((s) => s.kind === 'shelter');

    for (const structure of room.structures.values()) {
      let dirty = false;

      if (structure.kind === 'campfire' && structure.fuel > 0) {
        const sheltered = shelters.some(
          (sh) => Math.hypot(sh.x - structure.x, sh.z - structure.z) < 6.0,
        );
        const burnRate = room.weather === 'rain' && !sheltered ? 2.8 : 0.42;
        const prevFuel = structure.fuel;
        structure.fuel = Math.max(0, structure.fuel - burnRate * dt);
        if (
          Math.floor(prevFuel / 5) !== Math.floor(structure.fuel / 5) ||
          (prevFuel > 0 && structure.fuel === 0)
        ) {
          dirty = true;
        }

        if (structure.hasRawMeat && !structure.hasCookedMeat) {
          structure.cookingMeat = Math.min(100, structure.cookingMeat + dt * 11);
          if (structure.cookingMeat >= 100) {
            structure.hasRawMeat = false;
            structure.hasCookedMeat = true;
            structure.charcoalCount = Math.min(4, structure.charcoalCount + 1);
            dirty = true;
          } else if (Math.floor(structure.cookingMeat) % 20 === 0) {
            dirty = true;
          }
        }
      }

      if (structure.kind === 'water_collector') {
        const prevWater = structure.waterLevel;
        const fillRate = room.weather === 'rain' ? 5.5 : 0.45;
        structure.waterLevel = Math.min(100, structure.waterLevel + fillRate * dt);
        if (Math.floor(prevWater / 10) !== Math.floor(structure.waterLevel / 10)) {
          dirty = true;
        }
      }

      if (dirty) {
        broadcastRoom(room, { type: 'structure:updated', structure });
      }
    }

    if (Math.random() < 0.1) {
      spawnWildlifeNearPlayers(room);
    }

    const activePlayers = Array.from(room.clients.values());
    for (const [entityId, animal] of room.wildlife) {
      if (animal.state === 'dead') continue;

      let nearestClient: ConnectedClient | null = null;
      let nearestDist = Infinity;
      for (const c of activePlayers) {
        if (c.player.isDead || c.player.godMode) continue;
        const d = Math.hypot(c.player.x - animal.x, c.player.z - animal.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestClient = c;
        }
      }

      if (!nearestClient || nearestDist > 105) {
        room.wildlife.delete(entityId);
        continue;
      }

      if (animal.kind === 'jaguar' || animal.kind === 'caiman') {
        const isCaiman = animal.kind === 'caiman';
        const hasTorch = nearestClient.player.heldItem === 'torch';
        const aggroRadius = isCaiman ? 8.0 : hasTorch ? 6.5 : 18.5;
        const maxCaimanHeight = WATER_LEVEL + 2.2;

        const targetHeightOk = !isCaiman || getTerrainHeight(nearestClient.player.x, nearestClient.player.z, room.seed) < maxCaimanHeight + 1.2;

        if (nearestDist < aggroRadius && targetHeightOk && !(animal.kind === 'jaguar' && hasTorch)) {
          animal.state = 'chase';
          const desiredYaw = Math.atan2(
            nearestClient.player.x - animal.x,
            nearestClient.player.z - animal.z,
          );
          const speed = isCaiman ? 3.1 : 5.4;

          let moved = false;
          for (const offset of [0, 0.75, -0.75, 1.35, -1.35]) {
            const tryYaw = desiredYaw + offset;
            const nx = animal.x + Math.sin(tryYaw) * speed * dt;
            const nz = animal.z + Math.cos(tryYaw) * speed * dt;
            const ny = getTerrainHeight(nx, nz, room.seed);
            const terrainValid = isCaiman
              ? ny > WATER_LEVEL - 1.35 && ny < maxCaimanHeight
              : ny > WATER_LEVEL - 0.1;
            if (terrainValid && !isWildlifeBlocked(nx, nz, room)) {
              animal.yaw = tryYaw;
              animal.x = nx;
              animal.z = nz;
              animal.y = Math.max(WATER_LEVEL - 0.25, ny);
              moved = true;
              break;
            }
          }
          if (!moved) {
            animal.yaw = desiredYaw;
          }

          if (
            nearestDist < 2.15 &&
            !nearestClient.player.godMode &&
            now - nearestClient.lastHitAt > 1900 &&
            !hasObstacleBetween(animal.x, animal.z, nearestClient.player.x, nearestClient.player.z, room)
          ) {
            nearestClient.lastHitAt = now;
            sendToClient(nearestClient.ws, {
              type: 'player:attacked',
              targetPlayerId: nearestClient.player.id,
              damage: isCaiman ? 13 : 16,
              cause: isCaiman ? 'River Caiman bite' : 'Jaguar ambush',
            });
          }
        } else {
          animal.state = 'wander';
          if (Math.random() < 0.04) {
            animal.yaw += (Math.random() - 0.5) * 1.4;
          }
          const speed = isCaiman ? 1.0 : 1.8;
          const nx = animal.x + Math.sin(animal.yaw) * speed * dt;
          const nz = animal.z + Math.cos(animal.yaw) * speed * dt;
          const ny = getTerrainHeight(nx, nz, room.seed);
          const validTerrain = isCaiman
            ? ny < WATER_LEVEL + 1.2 && ny > WATER_LEVEL - 1.2
            : ny > WATER_LEVEL + 0.15;
          if (validTerrain && !isWildlifeBlocked(nx, nz, room)) {
            animal.x = nx;
            animal.z = nz;
            animal.y = Math.max(WATER_LEVEL - 0.25, ny);
          } else {
            animal.yaw += Math.PI * 0.7;
          }
        }
      } else {
        // Boar behavior
        if (animal.state === 'flee' || nearestDist < 5.5) {
          animal.state = 'flee';
          animal.yaw = Math.atan2(
            animal.x - nearestClient.player.x,
            animal.z - nearestClient.player.z,
          );
          const speed = 4.6;
          const nx = animal.x + Math.sin(animal.yaw) * speed * dt;
          const nz = animal.z + Math.cos(animal.yaw) * speed * dt;
          const ny = getTerrainHeight(nx, nz, room.seed);
          if (ny > WATER_LEVEL - 0.1) {
            animal.x = nx;
            animal.z = nz;
            animal.y = ny;
          }
          if (nearestDist > 18) animal.state = 'wander';
        } else {
          if (Math.random() < 0.05) {
            animal.yaw += (Math.random() - 0.5) * 1.3;
          }
          const speed = 1.2;
          const nx = animal.x + Math.sin(animal.yaw) * speed * dt;
          const nz = animal.z + Math.cos(animal.yaw) * speed * dt;
          const ny = getTerrainHeight(nx, nz, room.seed);
          if (ny > WATER_LEVEL + 0.15) {
            animal.x = nx;
            animal.z = nz;
            animal.y = ny;
          } else {
            animal.yaw += Math.PI * 0.65;
          }
        }
      }
    }

    broadcastRoom(room, {
      type: 'world:tick',
      worldTime: room.worldTime,
      timeFrozen: room.timeFrozen,
      weather: room.weather,
      players: getRoomVisiblePlayers(room),
      wildlife: Array.from(room.wildlife.values()),
      boats: Array.from(room.boats.values()),
    });
  }
}, 100);

async function startServer() {
  const app = express();
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json());

  app.get('/api/auth/status', (req, res) => {
    const status = getAuthStatus(req.query.username);
    res.json(status);
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = (req.body ?? {}) as { username?: unknown; password?: unknown };
    const result = authenticateUser(username, password, (uid) => activeUserClients.has(uid));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      token: result.token,
      userId: result.account.userId,
      username: result.account.username,
      isAdmin: result.account.isAdmin,
      isNewOrClaimed: result.isNewOrClaimed,
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const acc = verifySessionToken(token);
    if (!acc) {
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }
    res.json({
      userId: acc.userId,
      username: acc.username,
      isAdmin: acc.isAdmin,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.clients.size > 0 || r.id === 'amazonia')
      .map((r) => ({
        id: r.id,
        players: r.clients.size,
        weather: r.weather,
        worldTime: r.worldTime,
      }));
    if (list.length === 0) {
      list.push({ id: 'amazonia', players: 0, weather: 'clear', worldTime: 9.0 });
    }
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (!urlPath.startsWith('/vite-hmr')) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let clientRef: ConnectedClient | null = null;

    ws.on('message', (rawData) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(rawData)) as ClientMessage;
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'join') {
        const account = verifySessionToken(msg.token);
        if (!account) {
          sendToClient(ws, { type: 'auth:error', message: 'Invalid login session. Please sign in again.' });
          return;
        }
        if (activeUserClients.has(account.userId)) {
          sendToClient(ws, {
            type: 'auth:error',
            message: `Account ${account.username} (${account.userId}) is already online.`,
          });
          return;
        }

        const roomId = sanitizeRoomId(msg.roomId);
        const room = getOrCreateRoom(roomId);
        const playerId = nextId('plr');

        removeSleeperAcrossRooms(account.userId);

        const saved = account.savedState;
        const canRestoreSleeper = Boolean(saved && saved.roomId === roomId && !saved.isDead);
        const spawnX = canRestoreSleeper && saved ? saved.x : 0;
        const spawnZ = canRestoreSleeper && saved ? saved.z : 0;
        const spawnY =
          canRestoreSleeper && saved
            ? saved.y
            : getTerrainHeight(spawnX, spawnZ, room.seed);
        const spawnYaw = canRestoreSleeper && saved ? saved.yaw : 0;
        const godMode = Boolean(saved?.godMode);

        const player: RemotePlayerState = {
          id: playerId,
          userId: account.userId,
          name: account.username,
          isAdmin: account.isAdmin,
          color: sanitizeColor(msg.color),
          x: spawnX,
          y: spawnY,
          z: spawnZ,
          yaw: spawnYaw,
          pitch: canRestoreSleeper && saved ? saved.pitch : 0,
          heldItem: null,
          actionState: 'idle',
          hp: canRestoreSleeper && saved ? saved.vitals.hp : 100,
          isDead: false,
          isSleeping: false,
          godMode,
          allyIds: [],
        };

        clientRef = {
          ws,
          player,
          roomId,
          lastHitAt: 0,
          lastPvpAt: 0,
          lastStateSaveAt: Date.now(),
          lastVitals: canRestoreSleeper && saved ? saved.vitals : { ...DEFAULT_VITALS },
          lastInventory: canRestoreSleeper && saved ? saved.inventory : { ...account.protectedCounts },
          lastHotbar: canRestoreSleeper && saved ? saved.hotbarItems : [null, null, null, null, null],
        };
        room.clients.set(playerId, clientRef);
        activeUserClients.set(account.userId, clientRef);

        const pendingGifts = drainPendingGifts(account.userId);

        sendToClient(ws, {
          type: 'world:init',
          playerId,
          userId: account.userId,
          username: account.username,
          isAdmin: account.isAdmin,
          roomId,
          seed: room.seed,
          spawnX,
          spawnY,
          spawnZ,
          spawnYaw,
          worldTime: room.worldTime,
          timeFrozen: room.timeFrozen,
          weather: room.weather,
          depletedNodes: Array.from(room.depletedNodes.keys()),
          structures: Array.from(room.structures.values()),
          droppedItems: Array.from(room.droppedItems.values()),
          wildlife: Array.from(room.wildlife.values()),
          boats: Array.from(room.boats.values()),
          players: getRoomVisiblePlayers(room),
          chatHistory: room.chatHistory,
          protectedCounts: account.protectedCounts,
          pendingGifts,
          savedVitals: canRestoreSleeper && saved ? saved.vitals : undefined,
          savedInventory: canRestoreSleeper && saved ? saved.inventory : undefined,
          savedHotbar: canRestoreSleeper && saved ? saved.hotbarItems : undefined,
          savedGodMode: godMode,
          restoredFromSleeper: canRestoreSleeper,
        });

        const joinNote: ChatMessage = {
          id: nextId('msg'),
          senderId: 'system',
          senderName: 'Expedition',
          senderColor: '#84a98c',
          text: canRestoreSleeper
            ? `${player.name} (${account.userId}) woke up at their camp.`
            : `${player.name} (${account.userId}) dropped into the canopy.`,
          timestamp: Date.now(),
        };
        room.chatHistory = [...room.chatHistory.slice(-29), joinNote];
        broadcastRoom(room, { type: 'chat:message', message: joinNote });
        broadcastAdminUsers();
        return;
      }

      if (!clientRef) return;
      const room = rooms.get(clientRef.roomId);
      if (!room) return;

      if (msg.type === 'player:move') {
        if (
          Number.isFinite(msg.x) &&
          Number.isFinite(msg.y) &&
          Number.isFinite(msg.z) &&
          Number.isFinite(msg.yaw) &&
          Number.isFinite(msg.pitch)
        ) {
          clientRef.player.x = msg.x;
          clientRef.player.y = msg.y;
          clientRef.player.z = msg.z;
          clientRef.player.yaw = msg.yaw;
          clientRef.player.pitch = msg.pitch;
          clientRef.player.heldItem = msg.heldItem;
          clientRef.player.actionState = msg.actionState;
          clientRef.player.hp = Math.max(0, Math.min(100, Number(msg.hp) || 0));
          clientRef.player.isDead = Boolean(msg.isDead);
        }
        return;
      }

      if (msg.type === 'player:sync_state') {
        clientRef.lastVitals = sanitizeVitals(msg.vitals, clientRef.player.hp);
        clientRef.lastInventory = sanitizeInventory(msg.inventory);
        clientRef.lastHotbar = sanitizeHotbar(msg.hotbarItems);
        const now = Date.now();
        if (now - clientRef.lastStateSaveAt > 3500) {
          clientRef.lastStateSaveAt = now;
          saveSurvivorState(clientRef.player.userId, {
            roomId: room.id,
            x: clientRef.player.x,
            y: clientRef.player.y,
            z: clientRef.player.z,
            yaw: clientRef.player.yaw,
            pitch: clientRef.player.pitch,
            color: clientRef.player.color,
            isDead: clientRef.player.isDead,
            godMode: Boolean(clientRef.player.godMode),
            vitals: clientRef.lastVitals,
            inventory: clientRef.lastInventory,
            hotbarItems: clientRef.lastHotbar,
            updatedAt: now,
          });
        }
        return;
      }

      if (msg.type === 'player:logout') {
        clientRef.lastVitals = sanitizeVitals(msg.vitals, clientRef.player.hp);
        clientRef.lastInventory = sanitizeInventory(msg.inventory);
        clientRef.lastHotbar = sanitizeHotbar(msg.hotbarItems);
        const leaving = clientRef;
        clientRef = null;
        if (activeUserClients.get(leaving.player.userId) === leaving) {
          activeUserClients.delete(leaving.player.userId);
        }
        removePlayerFromAllBoats(room, leaving.player.id);
        room.clients.delete(leaving.player.id);
        for (const c of room.clients.values()) {
          c.player.allyIds = c.player.allyIds.filter((id) => id !== leaving.player.id);
        }
        persistClientAsSleeper(leaving, room);
        room.lastEmptyAt = Date.now();
        broadcastRoom(room, { type: 'player:left', playerId: leaving.player.id });
        sendToClient(leaving.ws, {
          type: 'player:logged_out',
          message: 'Signed out. Your sleeper body stays at this spot until you return.',
        });
        broadcastAdminUsers();
        return;
      }

      if (msg.type === 'ally:invite') {
        const target = room.clients.get(msg.targetPlayerId);
        if (!target || target.player.id === clientRef.player.id) return;
        if (clientRef.player.allyIds.includes(target.player.id)) return;
        sendToClient(target.ws, {
          type: 'ally:invited',
          fromId: clientRef.player.id,
          fromName: clientRef.player.name,
          fromColor: clientRef.player.color,
        });
        sendToClient(clientRef.ws, {
          type: 'ally:notice',
          text: `Ally invite sent to ${target.player.name}.`,
        });
        return;
      }

      if (msg.type === 'ally:respond') {
        const sender = room.clients.get(msg.fromPlayerId);
        if (!sender) return;
        if (msg.accept) {
          if (!clientRef.player.allyIds.includes(sender.player.id)) {
            clientRef.player.allyIds.push(sender.player.id);
          }
          if (!sender.player.allyIds.includes(clientRef.player.id)) {
            sender.player.allyIds.push(clientRef.player.id);
          }
          sendToClient(sender.ws, {
            type: 'ally:notice',
            text: `${clientRef.player.name} accepted! Friendly fire disabled.`,
          });
          sendToClient(clientRef.ws, {
            type: 'ally:notice',
            text: `Allied with ${sender.player.name}! Friendly fire disabled.`,
          });
        } else {
          sendToClient(sender.ws, {
            type: 'ally:notice',
            text: `${clientRef.player.name} declined your ally invite.`,
          });
        }
        return;
      }

      if (msg.type === 'ally:leave') {
        const selfId = clientRef.player.id;
        const target = room.clients.get(msg.targetPlayerId);
        clientRef.player.allyIds = clientRef.player.allyIds.filter((id) => id !== msg.targetPlayerId);
        if (target) {
          target.player.allyIds = target.player.allyIds.filter((id) => id !== selfId);
          sendToClient(target.ws, {
            type: 'ally:notice',
            text: `${clientRef.player.name} dissolved the alliance.`,
          });
        }
        sendToClient(clientRef.ws, {
          type: 'ally:notice',
          text: 'Alliance ended.',
        });
        return;
      }

      if (msg.type === 'player:hit') {
        // Check online target first, then sleepers in room
        const target = room.clients.get(msg.targetPlayerId);
        if (target) {
          if (target.player.id === clientRef.player.id || target.player.isDead) return;
          if (target.player.godMode) {
            sendToClient(clientRef.ws, {
              type: 'ally:notice',
              text: `${target.player.name} is protected by Godmode.`,
            });
            return;
          }
          // Strict server-side friendly-fire protection!
          if (clientRef.player.allyIds.includes(target.player.id)) {
            sendToClient(clientRef.ws, {
              type: 'ally:notice',
              text: `Cannot hit ally ${target.player.name}.`,
            });
            return;
          }
          const now = Date.now();
          if (now - clientRef.lastPvpAt < 400) return;
          const dist = Math.hypot(
            clientRef.player.x - target.player.x,
            clientRef.player.z - target.player.z,
          );
          if (dist > 5.0) return;
          clientRef.lastPvpAt = now;
          const dmg = Math.max(5, Math.min(35, Number(msg.damage) || 12));
          sendToClient(target.ws, {
            type: 'player:attacked',
            targetPlayerId: target.player.id,
            damage: dmg,
            cause: `Attacked by ${clientRef.player.name}`,
          });
          return;
        }

        // Hit a sleeping body
        if (msg.targetPlayerId.startsWith('sleeper_')) {
          const sleeperUid = msg.targetPlayerId.slice('sleeper_'.length);
          const sleeper = room.sleepers.get(sleeperUid);
          if (!sleeper || sleeper.isDead) return;
          if (sleeper.godMode) {
            sendToClient(clientRef.ws, {
              type: 'ally:notice',
              text: `${sleeper.name} is protected by Godmode.`,
            });
            return;
          }
          const now = Date.now();
          if (now - clientRef.lastPvpAt < 400) return;
          if (Math.hypot(clientRef.player.x - sleeper.x, clientRef.player.z - sleeper.z) > 5.0) return;
          clientRef.lastPvpAt = now;
          const dmg = Math.max(5, Math.min(35, Number(msg.damage) || 12));
          sleeper.hp = Math.max(0, sleeper.hp - dmg);
          if (sleeper.hp <= 0) {
            sleeper.isDead = true;
            const acc = findAccountByUserId(sleeperUid);
            if (acc?.savedState) {
              for (const [itemId, count] of Object.entries(acc.savedState.inventory) as Array<[ItemId, number]>) {
                const prot = acc.protectedCounts[itemId] ?? 0;
                const dropAmt = Math.max(0, (count ?? 0) - prot);
                if (dropAmt > 0) {
                  const angle = Math.random() * Math.PI * 2;
                  const drop: DroppedItem = {
                    id: nextId('drop'),
                    itemId,
                    count: dropAmt,
                    x: sleeper.x + Math.cos(angle) * 0.9,
                    y: sleeper.y,
                    z: sleeper.z + Math.sin(angle) * 0.9,
                  };
                  room.droppedItems.set(drop.id, drop);
                  broadcastRoom(room, { type: 'drop:added', drop });
                }
              }
              saveSurvivorState(sleeperUid, {
                ...acc.savedState,
                isDead: true,
                inventory: { ...acc.protectedCounts },
                vitals: { ...acc.savedState.vitals, hp: 0 },
              });
            }
            room.sleepers.delete(sleeperUid);
            broadcastRoom(room, { type: 'player:left', playerId: sleeper.id });
            sendToClient(clientRef.ws, {
              type: 'ally:notice',
              text: `Slain sleeping survivor ${sleeper.name}!`,
            });
          }
        }
        return;
      }

      if (msg.type === 'player:respawn') {
        removePlayerFromAllBoats(room, clientRef.player.id);
        const spawn = getRandomIslandSpawn(room.seed);
        clientRef.player.x = spawn.x;
        clientRef.player.y = spawn.y;
        clientRef.player.z = spawn.z;
        clientRef.player.hp = 100;
        clientRef.player.isDead = false;
        clearSavedSurvivorState(clientRef.player.userId);
        const acc = findAccountByUserId(clientRef.player.userId);
        sendToClient(clientRef.ws, {
          type: 'player:respawned',
          x: spawn.x,
          y: spawn.y,
          z: spawn.z,
          protectedCounts: acc?.protectedCounts ?? {},
        });
        return;
      }

      if (msg.type === 'player:consume_or_drop_protected') {
        if (msg.itemId && ITEMS[msg.itemId]) {
          decrementProtectedItem(
            clientRef.player.userId,
            msg.itemId,
            Math.max(1, Math.floor(msg.count) || 1),
          );
        }
        return;
      }

      if (msg.type === 'node:hit') {
        if (typeof msg.nodeId !== 'string' || room.depletedNodes.has(msg.nodeId)) return;
        const node = getNodeById(msg.nodeId, room.seed);
        if (!node) return;
        if (!canToolHarvestNode(node.kind, clientRef.player.heldItem)) {
          return;
        }
        const dmg = getHarvestDamage(node.kind, clientRef.player.heldItem);
        if (dmg <= 0) return;

        const maxHp = getNodeMaxHp(node.kind);
        const currentHp = room.nodeHp.get(msg.nodeId) ?? maxHp;
        const nextHp = currentHp - dmg;
        if (nextHp <= 0) {
          room.nodeHp.delete(msg.nodeId);
          room.depletedNodes.set(msg.nodeId, Date.now() + 90000);
          broadcastRoom(room, { type: 'node:depleted', nodeId: msg.nodeId });
        } else {
          room.nodeHp.set(msg.nodeId, nextHp);
        }
        return;
      }

      if (msg.type === 'structure:place') {
        if (
          (msg.kind !== 'campfire' && msg.kind !== 'shelter' && msg.kind !== 'water_collector') ||
          !Number.isFinite(msg.x) ||
          !Number.isFinite(msg.z)
        ) {
          return;
        }
        const groundY = getTerrainHeight(msg.x, msg.z, room.seed);
        if (groundY < WATER_LEVEL + 0.1) return;

        const structure: WorldStructure = {
          id: nextId(msg.kind),
          kind: msg.kind,
          x: msg.x,
          y: groundY,
          z: msg.z,
          rotY: Number.isFinite(msg.rotY) ? msg.rotY : 0,
          ownerName: clientRef.player.name,
          fuel: msg.kind === 'campfire' ? 85 : 0,
          cookingMeat: 0,
          hasRawMeat: false,
          hasCookedMeat: false,
          waterLevel: 0,
          charcoalCount: 0,
        };
        room.structures.set(structure.id, structure);
        broadcastRoom(room, { type: 'structure:added', structure });
        return;
      }

      if (msg.type === 'structure:interact') {
        const structure = room.structures.get(msg.structureId);
        if (!structure) return;

        if (msg.action === 'add_fuel' && structure.kind === 'campfire') {
          structure.fuel = Math.min(100, structure.fuel + 45);
          broadcastRoom(room, { type: 'structure:updated', structure });
        } else if (
          msg.action === 'place_meat' &&
          structure.kind === 'campfire' &&
          !structure.hasRawMeat &&
          !structure.hasCookedMeat
        ) {
          structure.hasRawMeat = true;
          structure.cookingMeat = 0;
          broadcastRoom(room, { type: 'structure:updated', structure });
        } else if (msg.action === 'take_meat' && structure.kind === 'campfire' && structure.hasCookedMeat) {
          structure.hasCookedMeat = false;
          structure.cookingMeat = 0;
          broadcastRoom(room, { type: 'structure:updated', structure });
        } else if (msg.action === 'take_charcoal' && structure.kind === 'campfire' && structure.charcoalCount > 0) {
          structure.charcoalCount -= 1;
          broadcastRoom(room, { type: 'structure:updated', structure });
        } else if (msg.action === 'take_water' && structure.kind === 'water_collector' && structure.waterLevel >= 20) {
          structure.waterLevel = Math.max(0, structure.waterLevel - 40);
          broadcastRoom(room, { type: 'structure:updated', structure });
        }
        return;
      }

      if (msg.type === 'item:drop') {
        if (!Number.isFinite(msg.x) || !Number.isFinite(msg.z)) return;
        const drop: DroppedItem = {
          id: nextId('drop'),
          itemId: msg.itemId,
          count: Math.max(1, Math.min(20, Math.floor(msg.count) || 1)),
          x: msg.x,
          y: getTerrainHeight(msg.x, msg.z, room.seed),
          z: msg.z,
        };
        room.droppedItems.set(drop.id, drop);
        broadcastRoom(room, { type: 'drop:added', drop });
        return;
      }

      if (msg.type === 'item:pickup') {
        if (room.droppedItems.has(msg.dropId)) {
          room.droppedItems.delete(msg.dropId);
          broadcastRoom(room, { type: 'drop:removed', dropId: msg.dropId });
        }
        return;
      }

      if (msg.type === 'wildlife:hit') {
        const animal = room.wildlife.get(msg.entityId);
        if (!animal || animal.state === 'dead') return;
        const dmg = Math.max(5, Math.min(40, Number(msg.damage) || 15));
        animal.hp -= dmg;
        if (animal.kind === 'boar') {
          animal.state = 'flee';
        }
        if (animal.hp <= 0) {
          animal.state = 'dead';
          room.wildlife.delete(animal.id);
          const meatDrop: DroppedItem = {
            id: nextId('drop'),
            itemId: 'raw_meat',
            count: animal.kind === 'jaguar' ? 3 : 2,
            x: animal.x,
            y: animal.y,
            z: animal.z,
          };
          room.droppedItems.set(meatDrop.id, meatDrop);
          broadcastRoom(room, { type: 'drop:added', drop: meatDrop });
        }
        return;
      }

      if (msg.type === 'boat:place') {
        if (!Number.isFinite(msg.x) || !Number.isFinite(msg.z)) return;
        const groundY = getTerrainHeight(msg.x, msg.z, room.seed);
        if (groundY > WATER_LEVEL + 0.95) return;
        const boat: WorldBoat = {
          id: nextId('boat'),
          x: msg.x,
          y: WATER_LEVEL + 0.04,
          z: msg.z,
          yaw: Number.isFinite(msg.yaw) ? msg.yaw : 0,
          speed: 0,
          ownerName: clientRef.player.name,
          driverId: null,
          passengerId: null,
        };
        room.boats.set(boat.id, boat);
        broadcastRoom(room, { type: 'boat:added', boat });
        return;
      }

      if (msg.type === 'boat:board') {
        const boat = room.boats.get(msg.boatId);
        if (!boat || clientRef.player.isDead) return;
        const pid = clientRef.player.id;
        if (boat.driverId === pid || boat.passengerId === pid) return;
        if (Math.hypot(clientRef.player.x - boat.x, clientRef.player.z - boat.z) > 7.5) return;
        if (boat.driverId && boat.passengerId) {
          sendToClient(clientRef.ws, { type: 'ally:notice', text: 'Boat already has 2 riders.' });
          return;
        }
        removePlayerFromAllBoats(room, pid);
        if (!boat.driverId) {
          boat.driverId = pid;
        } else if (!boat.passengerId) {
          boat.passengerId = pid;
        }
        broadcastRoom(room, { type: 'boat:updated', boat });
        return;
      }

      if (msg.type === 'boat:drive') {
        const boat = room.boats.get(msg.boatId);
        if (!boat || boat.driverId !== clientRef.player.id) return;
        if (!Number.isFinite(msg.x) || !Number.isFinite(msg.z) || !Number.isFinite(msg.yaw)) return;
        if (Math.hypot(msg.x - boat.x, msg.z - boat.z) > 8.0) return;
        const gh = getTerrainHeight(msg.x, msg.z, room.seed);
        if (gh > WATER_LEVEL + 0.45) return;
        boat.x = msg.x;
        boat.y = WATER_LEVEL + 0.04;
        boat.z = msg.z;
        boat.yaw = msg.yaw;
        boat.speed = Math.max(-6, Math.min(14, Number(msg.speed) || 0));
        return;
      }

      if (msg.type === 'boat:exit') {
        const boat = room.boats.get(msg.boatId);
        if (!boat) return;
        const pid = clientRef.player.id;
        let changed = false;
        if (boat.driverId === pid) {
          boat.driverId = null;
          boat.speed = 0;
          changed = true;
        }
        if (boat.passengerId === pid) {
          boat.passengerId = null;
          changed = true;
        }
        if (changed) {
          broadcastRoom(room, { type: 'boat:updated', boat });
        }
        return;
      }

      if (msg.type === 'chat:send') {
        if (typeof msg.text !== 'string') return;
        const text = msg.text.trim().slice(0, 180);
        if (!text) return;
        const chatMsg: ChatMessage = {
          id: nextId('chat'),
          senderId: clientRef.player.id,
          senderName: clientRef.player.name,
          senderColor: clientRef.player.color,
          text,
          timestamp: Date.now(),
        };
        room.chatHistory = [...room.chatHistory.slice(-29), chatMsg];
        broadcastRoom(room, { type: 'chat:message', message: chatMsg });
        return;
      }

      // Admin-only commands (strict server-side role verification)
      const callerAcc = msg.type.startsWith('admin:') ? findAccountByUserId(clientRef.player.userId) : null;
      if (msg.type.startsWith('admin:') && !callerAcc?.isAdmin) {
        sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Admin access denied.' });
        return;
      }

      if (msg.type === 'admin:list_users') {
        sendToClient(clientRef.ws, { type: 'admin:users', users: buildAdminUserList() });
        return;
      }

      if (msg.type === 'admin:set_role' && callerAcc) {
        const res = setAccountAdmin(msg.targetUserId, Boolean(msg.isAdmin));
        if (!res.ok) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: res.error });
          return;
        }
        const liveTarget = activeUserClients.get(res.account.userId);
        if (liveTarget) {
          liveTarget.player.isAdmin = res.account.isAdmin;
          sendToClient(liveTarget.ws, {
            type: 'admin:role_updated',
            isAdmin: res.account.isAdmin,
            message: res.account.isAdmin
              ? `${callerAcc.username} granted you Admin access.`
              : `${callerAcc.username} removed your Admin access.`,
          });
        }
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `${res.account.username} (${res.account.userId}) is now ${res.account.isAdmin ? 'Admin' : 'Survivor'}.`,
        });
        broadcastAdminUsers();
        return;
      }

      if (msg.type === 'admin:give_item' && callerAcc) {
        const targetAcc = findAccountByTarget(msg.targetUserId);
        if (!targetAcc) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Target user not found.' });
          return;
        }
        if (!msg.itemId || !ITEMS[msg.itemId]) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Unknown item.' });
          return;
        }
        const count = Math.max(1, Math.min(99, Math.floor(Number(msg.count) || 1)));
        const keepOnDeath = Boolean(msg.keepOnDeath);

        const liveTarget = activeUserClients.get(targetAcc.userId);
        if (liveTarget) {
          if (keepOnDeath) {
            addProtectedItem(targetAcc.userId, msg.itemId, count);
          }
          sendToClient(liveTarget.ws, {
            type: 'admin:gift_received',
            itemId: msg.itemId,
            count,
            keepOnDeath,
            fromAdmin: callerAcc.username,
          });
        } else {
          queueOfflineGift(targetAcc.userId, {
            itemId: msg.itemId,
            count,
            keepOnDeath,
            fromAdmin: callerAcc.username,
            timestamp: Date.now(),
          });
        }
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `Sent ${count}× ${ITEMS[msg.itemId].name} (${keepOnDeath ? 'Keep on Death' : 'Drops on Death'}) to ${targetAcc.username}.`,
        });
        return;
      }

      if (msg.type === 'admin:set_time' && callerAcc) {
        const hour = Number(msg.hour);
        if (!Number.isFinite(hour)) return;
        room.worldTime = ((hour % 24) + 24) % 24;
        const hStr = `${String(Math.floor(room.worldTime)).padStart(2, '0')}:00`;
        broadcastRoom(room, {
          type: 'world:tick',
          worldTime: room.worldTime,
          timeFrozen: room.timeFrozen,
          weather: room.weather,
          players: getRoomVisiblePlayers(room),
          wildlife: Array.from(room.wildlife.values()),
          boats: Array.from(room.boats.values()),
        });
        sendToClient(clientRef.ws, { type: 'admin:notice', text: `World time set to ${hStr}.` });
        return;
      }

      if (msg.type === 'admin:freeze_time' && callerAcc) {
        room.timeFrozen = Boolean(msg.locked);
        broadcastRoom(room, {
          type: 'world:tick',
          worldTime: room.worldTime,
          timeFrozen: room.timeFrozen,
          weather: room.weather,
          players: getRoomVisiblePlayers(room),
          wildlife: Array.from(room.wildlife.values()),
          boats: Array.from(room.boats.values()),
        });
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: room.timeFrozen ? 'World clock locked.' : 'World clock resumed.',
        });
        return;
      }

      if (msg.type === 'admin:set_weather' && callerAcc) {
        if (msg.weather !== 'clear' && msg.weather !== 'overcast' && msg.weather !== 'rain') return;
        room.weather = msg.weather;
        room.weatherTimer = 140;
        broadcastRoom(room, {
          type: 'world:tick',
          worldTime: room.worldTime,
          timeFrozen: room.timeFrozen,
          weather: room.weather,
          players: getRoomVisiblePlayers(room),
          wildlife: Array.from(room.wildlife.values()),
          boats: Array.from(room.boats.values()),
        });
        sendToClient(clientRef.ws, { type: 'admin:notice', text: `Weather changed to ${msg.weather}.` });
        return;
      }

      if (msg.type === 'admin:broadcast' && callerAcc) {
        if (typeof msg.text !== 'string') return;
        const text = msg.text.trim().slice(0, 180);
        if (!text) return;
        const sysMsg: ChatMessage = {
          id: nextId('ann'),
          senderId: 'admin',
          senderName: `ADMIN ${callerAcc.username}`,
          senderColor: '#ffd166',
          text,
          timestamp: Date.now(),
        };
        room.chatHistory = [...room.chatHistory.slice(-29), sysMsg];
        broadcastRoom(room, { type: 'chat:message', message: sysMsg });
        broadcastRoom(room, { type: 'admin:notice', text: `[ADMIN] ${text}` });
        return;
      }

      if (msg.type === 'admin:heal_user' && callerAcc) {
        const targetAcc = findAccountByTarget(msg.targetUserId);
        const liveTarget = targetAcc ? activeUserClients.get(targetAcc.userId) : undefined;
        if (!liveTarget) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Target player is offline.' });
          return;
        }
        liveTarget.player.hp = 100;
        liveTarget.player.isDead = false;
        sendToClient(liveTarget.ws, { type: 'player:healed', byAdmin: callerAcc.username });
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `Fully healed ${liveTarget.player.name}.`,
        });
        broadcastAdminUsers();
        return;
      }

      if (msg.type === 'admin:heal_all' && callerAcc) {
        let count = 0;
        for (const c of room.clients.values()) {
          c.player.hp = 100;
          c.player.isDead = false;
          sendToClient(c.ws, { type: 'player:healed', byAdmin: callerAcc.username });
          count++;
        }
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `Restored 100% vitals for all ${count} online player(s) in room.`,
        });
        broadcastAdminUsers();
        return;
      }

      if (msg.type === 'admin:toggle_godmode' && callerAcc) {
        const targetAcc = findAccountByTarget(msg.targetUserId);
        if (!targetAcc) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Target user not found.' });
          return;
        }
        const enabled = Boolean(msg.enabled);
        const liveTarget = activeUserClients.get(targetAcc.userId);
        if (liveTarget) {
          liveTarget.player.godMode = enabled;
          if (enabled) {
            liveTarget.player.hp = 100;
            liveTarget.player.isDead = false;
          }
          sendToClient(liveTarget.ws, {
            type: 'player:godmode',
            enabled,
            byAdmin: callerAcc.username,
          });
        }
        if (targetAcc.savedState) {
          saveSurvivorState(targetAcc.userId, { ...targetAcc.savedState, godMode: enabled });
        }
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `${targetAcc.username} Godmode ${enabled ? 'ENABLED' : 'DISABLED'}.`,
        });
        broadcastAdminUsers();
        return;
      }

      if (msg.type === 'admin:kill_user' && callerAcc) {
        const targetAcc = findAccountByTarget(msg.targetUserId);
        if (!targetAcc) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Target user not found.' });
          return;
        }
        if (targetAcc.key === 'misg2733' || targetAcc.userId === callerAcc.userId) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Cannot slay this account.' });
          return;
        }
        const liveTarget = activeUserClients.get(targetAcc.userId);
        if (!liveTarget) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Target player is offline.' });
          return;
        }
        liveTarget.player.godMode = false;
        sendToClient(liveTarget.ws, {
          type: 'player:godmode',
          enabled: false,
          byAdmin: callerAcc.username,
        });
        sendToClient(liveTarget.ws, {
          type: 'player:attacked',
          targetPlayerId: liveTarget.player.id,
          damage: 999,
          cause: `Smitten by Admin ${callerAcc.username}`,
        });
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `Slain ${targetAcc.username} (${targetAcc.userId}).`,
        });
        return;
      }

      if (msg.type === 'admin:teleport' && callerAcc) {
        const targetAcc = findAccountByTarget(msg.targetUserId);
        const liveTarget = targetAcc ? activeUserClients.get(targetAcc.userId) : undefined;
        if (!liveTarget) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Target player is offline.' });
          return;
        }
        if (liveTarget.roomId !== clientRef.roomId) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Target player is in another room.' });
          return;
        }
        if (msg.mode === 'to_user') {
          removePlayerFromAllBoats(room, clientRef.player.id);
          const tx = liveTarget.player.x + 1.8;
          const tz = liveTarget.player.z + 1.8;
          const ty = Math.max(WATER_LEVEL, getTerrainHeight(tx, tz, room.seed));
          clientRef.player.x = tx;
          clientRef.player.y = ty;
          clientRef.player.z = tz;
          sendToClient(clientRef.ws, {
            type: 'player:teleported',
            x: tx,
            y: ty,
            z: tz,
            reason: `Teleported to ${liveTarget.player.name}`,
          });
        } else {
          removePlayerFromAllBoats(room, liveTarget.player.id);
          const tx = clientRef.player.x + 1.8;
          const tz = clientRef.player.z + 1.8;
          const ty = Math.max(WATER_LEVEL, getTerrainHeight(tx, tz, room.seed));
          liveTarget.player.x = tx;
          liveTarget.player.y = ty;
          liveTarget.player.z = tz;
          sendToClient(liveTarget.ws, {
            type: 'player:teleported',
            x: tx,
            y: ty,
            z: tz,
            reason: `Summoned by Admin ${callerAcc.username}`,
          });
          sendToClient(clientRef.ws, {
            type: 'admin:notice',
            text: `Summoned ${liveTarget.player.name} to your location.`,
          });
        }
        return;
      }

      if (msg.type === 'admin:teleport_coords' && callerAcc) {
        if (!Number.isFinite(msg.x) || !Number.isFinite(msg.z)) return;
        const tx = Math.max(-50000, Math.min(50000, msg.x));
        const tz = Math.max(-50000, Math.min(50000, msg.z));
        const ty = Math.max(WATER_LEVEL + 0.15, getTerrainHeight(tx, tz, room.seed));
        removePlayerFromAllBoats(room, clientRef.player.id);
        clientRef.player.x = tx;
        clientRef.player.y = ty;
        clientRef.player.z = tz;
        sendToClient(clientRef.ws, {
          type: 'player:teleported',
          x: tx,
          y: ty,
          z: tz,
          reason: `Teleported to (${Math.round(tx)}, ${Math.round(tz)})`,
        });
        return;
      }

      if (msg.type === 'admin:spawn_boat' && callerAcc) {
        if (!Number.isFinite(msg.x) || !Number.isFinite(msg.z)) return;
        const boat: WorldBoat = {
          id: nextId('boat'),
          x: msg.x,
          y: WATER_LEVEL + 0.04,
          z: msg.z,
          yaw: Number.isFinite(msg.yaw) ? msg.yaw : 0,
          speed: 0,
          ownerName: callerAcc.username,
          driverId: null,
          passengerId: null,
        };
        room.boats.set(boat.id, boat);
        broadcastRoom(room, { type: 'boat:added', boat });
        sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Spawned 2-player Outrigger Canoe.' });
        return;
      }

      if (msg.type === 'admin:clear_boats' && callerAcc) {
        const ids = Array.from(room.boats.keys());
        room.boats.clear();
        for (const boatId of ids) {
          broadcastRoom(room, { type: 'boat:removed', boatId });
        }
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `Cleared ${ids.length} boat(s) in room.`,
        });
        return;
      }

      if (msg.type === 'admin:spawn_wildlife' && callerAcc) {
        if (msg.kind !== 'boar' && msg.kind !== 'jaguar' && msg.kind !== 'caiman') return;
        if (!Number.isFinite(msg.x) || !Number.isFinite(msg.z)) return;
        const sx = msg.x;
        const sz = msg.z;
        const sy = Math.max(WATER_LEVEL - 0.15, getTerrainHeight(sx, sz, room.seed));
        const maxHp = msg.kind === 'jaguar' ? 65 : msg.kind === 'caiman' ? 55 : 45;
        const entity: WildlifeEntity = {
          id: nextId(msg.kind),
          kind: msg.kind,
          x: sx,
          y: sy,
          z: sz,
          yaw: Math.random() * Math.PI * 2,
          hp: maxHp,
          maxHp,
          state: 'wander',
        };
        room.wildlife.set(entity.id, entity);
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `Spawned wild ${msg.kind} nearby.`,
        });
        return;
      }

      if (msg.type === 'admin:clear_wildlife' && callerAcc) {
        room.wildlife.clear();
        sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Cleared all active wildlife in room.' });
        return;
      }

      if (msg.type === 'admin:kick_user' && callerAcc) {
        const targetAcc = findAccountByTarget(msg.targetUserId);
        if (!targetAcc) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Target user not found.' });
          return;
        }
        if (targetAcc.key === 'misg2733' || targetAcc.userId === callerAcc.userId) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'Cannot kick this account.' });
          return;
        }
        const liveTarget = activeUserClients.get(targetAcc.userId);
        if (!liveTarget) {
          sendToClient(clientRef.ws, { type: 'admin:notice', text: 'User is not currently online.' });
          return;
        }
        sendToClient(liveTarget.ws, {
          type: 'player:kicked',
          reason: `Removed from world by Admin ${callerAcc.username}.`,
        });
        setTimeout(() => {
          try {
            liveTarget.ws.close();
          } catch {
            // ignore
          }
        }, 60);
        sendToClient(clientRef.ws, {
          type: 'admin:notice',
          text: `Kicked ${targetAcc.username} (${targetAcc.userId}).`,
        });
      }
    });

    ws.on('close', () => {
      if (!clientRef) return;
      if (activeUserClients.get(clientRef.player.userId) === clientRef) {
        activeUserClients.delete(clientRef.player.userId);
      }
      const room = rooms.get(clientRef.roomId);
      if (room) {
        const leftId = clientRef.player.id;
        removePlayerFromAllBoats(room, leftId);
        room.clients.delete(leftId);
        for (const c of room.clients.values()) {
          c.player.allyIds = c.player.allyIds.filter((id) => id !== leftId);
        }
        persistClientAsSleeper(clientRef, room);
        room.lastEmptyAt = Date.now();
        broadcastRoom(room, { type: 'player:left', playerId: leftId });
      }
      broadcastAdminUsers();
    });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const isDev = process.env.NODE_ENV === 'development' || !fs.existsSync(path.join(distDir, 'index.html'));

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server, path: '/vite-hmr' },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { path: '/vite-hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Canopy Zero server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
